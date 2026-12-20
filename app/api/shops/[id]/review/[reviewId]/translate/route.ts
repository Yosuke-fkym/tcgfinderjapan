import { NextRequest, NextResponse } from "next/server";
import { detectLang } from "@/lib/langTranslation/util";
import { safeTranslate } from "@/lib/langTranslation/provider";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isValidRecordId } from "@/lib/admin/validation";

const ALLOWED_TARGETS = new Set(["en", "jp"]);

// Best-effort in-memory rate limiting for serverless deployments (per warm instance;
// resets on cold starts and is not shared across concurrent Vercel instances/regions).
const REQUEST_WINDOW_MS = 60 * 1000; // 1 minute
const MAX_REQUESTS_PER_IP = 30;
const TRANSLATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_EXTERNAL_TRANSLATIONS_PER_IP = 10;
const MAX_TRACKED_KEYS = 5000;

type RateEntry = {
  count: number;
  resetAt: number;
};

type TranslationResult =
  | { ok: true; translatedText: string }
  | { ok: false; status: number; error: string };

const requestCounts = new Map<string, RateEntry>();
const externalTranslateCounts = new Map<string, RateEntry>();
// Deduplicate concurrent translate + DB persistence operations for the same reviewId + target.
const inFlightTranslations = new Map<string, Promise<TranslationResult>>();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function getClientIp(req: NextRequest): string {
  const vercelForwarded = req.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    return vercelForwarded.split(",")[0].trim() || "unknown";
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return "unknown";
}

function pruneExpired(store: Map<string, RateEntry>, now: number) {
  if (store.size < MAX_TRACKED_KEYS) return;
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt <= now) store.delete(key);
  }
}

function consumeRateLimit(
  store: Map<string, RateEntry>,
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  pruneExpired(store, now);

  const entry = store.get(key);
  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; reviewId: string }> }
) {
  try {
    // 1. Validate route IDs and payload BEFORE consuming rate-limit quota.
    const { id: shopId, reviewId } = await params;

    if (!isValidRecordId(shopId) || !isValidRecordId(reviewId)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid shop or review ID.",
        },
        { status: 400 },
      );
    }

    const body = await req.json().catch(() => null);
    const target = typeof body?.target === "string" ? body.target : "";

    if (!ALLOWED_TARGETS.has(target)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid target language.",
        },
        { status: 400 },
      );
    }

    // 2. Apply general per-IP rate limit before DB lookup and translation work.
    const clientIp = getClientIp(req);
    const reqLimit = consumeRateLimit(
      requestCounts,
      clientIp,
      MAX_REQUESTS_PER_IP,
      REQUEST_WINDOW_MS,
    );
    if (!reqLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many translation requests. Please try again later.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(reqLimit.retryAfterSeconds) },
        },
      );
    }

    const { data: review, error } = await supabaseAdmin
      .from("reviews")
      .select("id, comment, review_text_in_langs")
      .eq("id", reviewId)
      .eq("shop_id", shopId)
      .maybeSingle();

    if (error) {
      console.error("Review lookup error:", error);
      return NextResponse.json(
        {
          success: false,
          error: "Failed to load review.",
        },
        { status: 500 },
      );
    }

    if (!review) {
      return NextResponse.json(
        {
          success: false,
          error: "Review not found.",
        },
        { status: 404 },
      );
    }

    const comment = typeof review.comment === "string" ? review.comment : "";
    const translations: Record<string, unknown> = isPlainObject(
      review.review_text_in_langs,
    )
      ? review.review_text_in_langs
      : {};

    // Already translated (non-empty string in plain object cache)
    const cachedTranslation = translations[target];
    if (
      typeof cachedTranslation === "string" &&
      cachedTranslation.trim().length > 0
    ) {
      return NextResponse.json({
        success: true,
        translatedText: cachedTranslation,
        cached: true,
      });
    }

    // Empty comment — no external API call needed
    if (!comment.trim()) {
      return NextResponse.json({
        success: true,
        translatedText: comment,
        cached: true,
      });
    }

    const source = detectLang(comment);

    // Original language == target
    if (source === target) {
      return NextResponse.json({
        success: true,
        translatedText: comment,
        cached: true,
      });
    }

    // 3. Deduplicate translate + DB persistence as a single shared in-flight operation.
    const flightKey = `${review.id}:${target}`;
    let pending = inFlightTranslations.get(flightKey);

    if (!pending) {
      const extLimit = consumeRateLimit(
        externalTranslateCounts,
        clientIp,
        MAX_EXTERNAL_TRANSLATIONS_PER_IP,
        TRANSLATE_WINDOW_MS,
      );
      if (!extLimit.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: "Too many translation requests. Please try again later.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(extLimit.retryAfterSeconds) },
          },
        );
      }

      const operation = (async (): Promise<TranslationResult> => {
        try {
          const translated = await safeTranslate(comment, target);

          if (typeof translated !== "string" || !translated.trim()) {
            console.error("Empty translation result for review:", review.id, target);
            return {
              ok: false,
              status: 502,
              error: "Translation failed. Please try again later.",
            };
          }

          const updatedTranslations = {
            ...translations,
            [source]: comment,
            [target]: translated,
          };

          const { error: updateError } = await supabaseAdmin
            .from("reviews")
            .update({
              review_text_in_langs: updatedTranslations,
            })
            .eq("id", review.id)
            .eq("shop_id", shopId);

          if (updateError) {
            console.error("Failed to save review translation:", updateError);
            return {
              ok: false,
              status: 500,
              error: "Failed to save translation.",
            };
          }

          return { ok: true, translatedText: translated };
        } catch (err) {
          console.error(
            "In-flight translation error for review:",
            review.id,
            target,
            err,
          );
          return {
            ok: false,
            status: 500,
            error: "Translation failed. Please try again later.",
          };
        }
      })();

      // Keep entry registered until both translation and DB persistence settle; clean up on success or failure.
      pending = operation.finally(() => {
        inFlightTranslations.delete(flightKey);
      });
      inFlightTranslations.set(flightKey, pending);
    }

    const result = await pending;

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error,
        },
        { status: result.status },
      );
    }

    return NextResponse.json({
      success: true,
      translatedText: result.translatedText,
      cached: false,
    });
  } catch (error) {
    console.error("POST /api/shops/[id]/review/[reviewId]/translate error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Translation failed. Please try again later.",
      },
      { status: 500 },
    );
  }
}