// app/api/admin/articles/[slug]/route.ts
// GET — fetches a single published article by slug.
// Never exposes password_hash to clients, and blocks protected article content
// unless the requester is an admin or holds a valid HMAC-signed access cookie.

import { supabaseAdmin } from "@/lib/supabase/admin";
import { isAdminUser } from "@/lib/auth/requireAdmin";
import {
  hasValidArticleAccessCookie,
  isValidArticleSlug,
} from "@/lib/articles/access";
import { privateJson } from "@/lib/http/privateResponse";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  if (!slug || !isValidArticleSlug(slug)) {
    return Response.json({ error: "Invalid article slug." }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(`
      id,
      title,
      slug,
      excerpt,
      content,
      thumbnail_url,
      published_at,
      status,
      is_protected,
      password_hash,
      shopify_url,
      blog_categories:category_id (
        id,
        name,
        slug
      ),
      article_tags (
        general_blog_tags (
          id,
          name,
          slug
        )
      )
    `)
    .eq("slug", slug)
    .eq("status", "published")
    .single();

  if (error || !data) {
    return Response.json({ error: "Article not found." }, { status: 404 });
  }

  // Always strip password_hash before anything can leave this handler.
  const { password_hash, ...safeArticle } = data;

  if (safeArticle.is_protected) {
    const isAdmin = await isAdminUser();
    const unlocked = password_hash
      ? await hasValidArticleAccessCookie(slug, password_hash)
      : false;

    if (!isAdmin && !unlocked) {
      return privateJson(
        {
          error: "This article is password protected.",
          is_protected: true,
          locked: true,
        },
        { status: 403 },
      );
    }

    // Unlocked protected content must never be cached by shared proxies/CDNs.
    return privateJson({ data: safeArticle });
  }

  return Response.json({ data: safeArticle });
}