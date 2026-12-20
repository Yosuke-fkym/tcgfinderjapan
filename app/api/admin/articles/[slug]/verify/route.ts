import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import bcrypt from "bcryptjs";
import {
  ARTICLE_ACCESS_COOKIE_MAX_AGE,
  checkVerifyRateLimit,
  clearVerifyFailures,
  createArticleAccessToken,
  getArticleAccessCookieName,
  isValidArticleSlug,
  recordVerifyFailure,
} from "@/lib/articles/access";

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;

    if (!slug || !isValidArticleSlug(slug)) {
      return Response.json({ error: "Invalid article slug." }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";

    if (!password.trim() || password.length > 256) {
      return Response.json({ error: "Missing required fields." }, { status: 400 });
    }

    const rateKey = `${getClientIp(req)}:${slug}`;
    const rateCheck = checkVerifyRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return Response.json(
        { error: "Too many failed attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
        },
      );
    }

    const { data: article, error } = await supabaseAdmin
      .from("articles")
      .select("id, slug, is_protected, password_hash")
      .eq("slug", slug)
      .eq("status", "published")
      .single();

    if (error || !article) {
      return Response.json({ error: "Article not found." }, { status: 404 });
    }

    if (!article.is_protected || !article.password_hash) {
      return Response.json({ error: "This article is not protected." }, { status: 400 });
    }

    const valid = await bcrypt.compare(password, article.password_hash);

    if (!valid) {
      recordVerifyFailure(rateKey);
      return Response.json({ error: "Incorrect password. Please try again." }, { status: 401 });
    }

    clearVerifyFailures(rateKey);

    // HMAC-signed token bound to slug + current password hash fingerprint.
    // Changing the password changes password_hash -> invalidates all old cookies.
    const cookieName = getArticleAccessCookieName(slug);
    const cookieValue = createArticleAccessToken(slug, article.password_hash);

    const isProd = process.env.NODE_ENV === "production";

    const cookieHeader = [
      `${cookieName}=${cookieValue}`,
      `Max-Age=${ARTICLE_ACCESS_COOKIE_MAX_AGE}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      ...(isProd ? ["Secure"] : []),
    ].join("; ");

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": cookieHeader,
      },
    });
  } catch (err) {
    console.error("POST /api/admin/articles/[slug]/verify error:", err);
    return Response.json({ error: "Server error." }, { status: 500 });
  }
}