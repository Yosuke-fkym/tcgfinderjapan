import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

// Restrict slugs to cookie-safe characters so Set-Cookie headers cannot be injected.
const ARTICLE_SLUG_RE = /^[A-Za-z0-9_-]{1,255}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ARTICLE_ACCESS_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export function isValidArticleSlug(slug: string): boolean {
  return typeof slug === "string" && ARTICLE_SLUG_RE.test(slug);
}

export function isValidUuid(id: string): boolean {
  return typeof id === "string" && UUID_RE.test(id);
}

export function getArticleAccessCookieName(slug: string): string {
  return `tcg_article_${slug}`;
}

function getHmacSecret(): Buffer {
  const dedicated = process.env.ARTICLE_ACCESS_SECRET;
  if (dedicated && dedicated.trim().length > 0) {
    return Buffer.from(dedicated, "utf8");
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey && serviceRoleKey.trim().length > 0) {
    // Derive a domain-separated signing key so the raw key is never used directly.
    return createHmac("sha256", serviceRoleKey)
      .update("tcg-article-access-cookie-v1")
      .digest();
  }

  throw new Error(
    "Missing ARTICLE_ACCESS_SECRET (or SUPABASE_SERVICE_ROLE_KEY fallback) for signing article access cookies.",
  );
}

// Short fingerprint binds cookies to the current password hash so password changes invalidate old cookies.
function makePasswordFingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 16);
}

function signPayload(payload: string): string {
  return createHmac("sha256", getHmacSecret()).update(payload).digest("hex");
}

export function createArticleAccessToken(
  slug: string,
  passwordHash: string,
): string {
  if (!isValidArticleSlug(slug)) {
    throw new Error("Invalid article slug.");
  }
  const fp = makePasswordFingerprint(passwordHash);
  const payload = `v1.${slug}.${fp}`;
  const sig = signPayload(payload);
  return `${fp}.${sig}`;
}

export function verifyArticleAccessToken(
  slug: string,
  passwordHash: string,
  cookieValue: string | undefined,
): boolean {
  if (!cookieValue || !isValidArticleSlug(slug) || !passwordHash) {
    return false;
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;

  const [providedFp, providedSig] = parts;
  const expectedFp = makePasswordFingerprint(passwordHash);

  if (providedFp !== expectedFp) return false;

  const expectedSig = signPayload(`v1.${slug}.${expectedFp}`);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function hasValidArticleAccessCookie(
  slug: string,
  passwordHash: string,
): Promise<boolean> {
  if (!isValidArticleSlug(slug) || !passwordHash) return false;
  const cookieStore = await cookies();
  const value = cookieStore.get(getArticleAccessCookieName(slug))?.value;
  return verifyArticleAccessToken(slug, passwordHash, value);
}

export function computeReadingTimeMinutes(
  content: string | null | undefined,
): number {
  if (!content) return 1;
  const plainText = content
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = plainText ? plainText.split(" ").length : 0;
  return Math.max(1, Math.ceil(words / 200));
}

// ── Best-effort in-memory rate limiter for password verification ─────────────
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const MAX_TRACKED_KEYS = 5000;

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const failedAttempts = new Map<string, RateLimitEntry>();

function pruneExpired(now: number) {
  if (failedAttempts.size < MAX_TRACKED_KEYS) return;
  for (const [key, entry] of failedAttempts.entries()) {
    if (entry.resetAt <= now) {
      failedAttempts.delete(key);
    }
  }
}

export function checkVerifyRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  pruneExpired(now);

  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    if (entry) failedAttempts.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordVerifyFailure(key: string): void {
  const now = Date.now();
  pruneExpired(now);

  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  entry.count += 1;
}

export function clearVerifyFailures(key: string): void {
  failedAttempts.delete(key);
}
