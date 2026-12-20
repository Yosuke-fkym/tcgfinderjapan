// app/api/admin/articles/route.ts
// GET supports: ?status= &category= &tag= &orderBy= &order=
// POST — creates a new article. Hashes password if is_protected=true.

import { supabaseAdmin } from "@/lib/supabase/admin";
import { isAdminUser, requireAdmin } from "@/lib/auth/requireAdmin";
import {
  computeReadingTimeMinutes,
  isValidArticleSlug,
} from "@/lib/articles/access";
import { privateJson } from "@/lib/http/privateResponse";
import bcrypt from "bcryptjs";

type ArticleRow = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  thumbnail_url: string | null;
  published_at: string | null;
  status: string;
  is_featured: boolean;
  is_protected: boolean;
  category_id: string;
  blog_categories: { id: string; name: string; slug: string } | { id: string; name: string; slug: string }[] | null;
  article_tags: { general_blog_tags: { id: string; name: string; slug: string } | { id: string; name: string; slug: string }[] | null }[] | null;
};

const ALLOWED_ORDER_BY = new Set([
  "published_at",
  "created_at",
  "updated_at",
  "title",
]);
const ALLOWED_STATUSES = new Set(["draft", "published"]);

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const isAdmin = await isAdminUser();

  const requestedStatus = searchParams.get("status");
  const categorySlug    = searchParams.get("category");
  const tagSlug         = searchParams.get("tag");
  const rawOrderBy      = searchParams.get("orderBy") ?? "created_at";
  const orderBy         = ALLOWED_ORDER_BY.has(rawOrderBy)
    ? rawOrderBy
    : "created_at";
  const ascending       = searchParams.get("order") === "asc";

  let query = supabaseAdmin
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
      is_featured,
      is_protected,
      category_id,
      blog_categories:category_id (
        id,
        name,
        slug
      ),
      article_tags (
        general_blog_tags:general_blog_tag_id (
          id,
          name,
          slug
        )
      )
    `)
    .order("is_featured", { ascending: false })
    .order(orderBy, { ascending });

  // Non-admin callers may only ever read published articles.
  if (!isAdmin) {
    query = query.eq("status", "published");
  } else if (requestedStatus && ALLOWED_STATUSES.has(requestedStatus)) {
    query = query.eq("status", requestedStatus);
  }
  if (categorySlug) query = query.eq("blog_categories.slug", categorySlug);

  const { data, error } = await query;

  if (error) {
    return isAdmin
      ? privateJson({ error: error.message }, { status: 400 })
      : Response.json({ error: error.message }, { status: 400 });
  }

  let result = (data ?? []) as unknown as ArticleRow[];

  if (categorySlug) {
    result = result.filter((a) => a.blog_categories !== null);
  }

  if (tagSlug) {
    result = result.filter((a) =>
      a.article_tags?.some((at) => {
        const tag = at.general_blog_tags;
        return Array.isArray(tag)
          ? tag.some((t) => t.slug === tagSlug)
          : tag?.slug === tagSlug;
      })
    );
  }

  // password_hash is not selected above; redact protected article bodies for non-admins.
  const responseData = result.map((article) => {
    if (!isAdmin && article.is_protected) {
      return {
        ...article,
        reading_time_minutes: computeReadingTimeMinutes(article.content),
        content: "",
      };
    }
    return article;
  });

  // Admin responses may include drafts and protected article content — never cache publicly.
  return isAdmin
    ? privateJson({ data: responseData })
    : Response.json({ data: responseData });
}

// POST /api/admin/articles
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();

    const {
      title,
      slug,
      excerpt,
      content,
      thumbnail_url,
      category_id,
      status,
      tag_ids,
      is_protected = false,
      password_hash,
      is_featured,
      shopify_url
    }: {
      title: string;
      slug: string;
      excerpt: string;
      content: string;
      thumbnail_url?: string | null;
      category_id: string;
      status: "draft" | "published";
      tag_ids?: string[];
      is_protected?: boolean;
      is_featured: boolean;
      password_hash?: string;
      shopify_url?: string | null;
    } = body;

    // Validate slug & status before writing
    if (!isValidArticleSlug(slug)) {
      return Response.json(
        { error: "Invalid article slug format." },
        { status: 400 }
      );
    }

    if (!ALLOWED_STATUSES.has(status)) {
      return Response.json(
        { error: "Invalid article status." },
        { status: 400 }
      );
    }

    // Validate: protected articles must provide a password
    if (is_protected && !password_hash?.trim()) {
      return Response.json(
        { error: "Password is required for protected articles." },
        { status: 400 }
      );
    }

    // Hash the password server-side — never store plain text
    const hashedPassword = is_protected && password_hash
      ? await bcrypt.hash(password_hash.trim(), 12)
      : null;

    const { data: article, error: articleError } = await supabaseAdmin
      .from("articles")
      .insert({
        title,
        slug,
        excerpt,
        content,
        thumbnail_url: thumbnail_url || null,
        category_id,
        is_featured,
        status,
        shopify_url: shopify_url || null,
        published_at: status === "published" ? new Date().toISOString() : null,
        is_protected,
        password_hash: hashedPassword,
      })
      .select()
      .single();

    if (articleError || !article) {
      return Response.json(
        { error: articleError?.message || "Article creation failed." },
        { status: 400 }
      );
    }

    if (tag_ids && tag_ids.length > 0) {
      const { error: tagError } = await supabaseAdmin
        .from("article_tags")
        .insert(
          tag_ids.map((tag_id) => ({ article_id: article.id, general_blog_tag_id: tag_id }))
        );
      if (tagError) console.error("Failed to insert article_tags:", tagError.message);
    }

    // Strip password_hash from response
    const safeArticle = { ...article };
    delete safeArticle.password_hash;

    return Response.json({ success: true, article: safeArticle }, { status: 200 });
  } catch (err) {
    console.error("POST /api/admin/articles error:", err);
    return Response.json({ error: "Server error." }, { status: 500 });
  }
}