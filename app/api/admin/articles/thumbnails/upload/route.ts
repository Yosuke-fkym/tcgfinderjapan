import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidUuid } from "@/lib/articles/access";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

// POST /api/admin/articles/thumbnails/upload
// Uploads a single raster thumbnail image to the "article-images" bucket
// and optionally updates the article's thumbnail_url if articleId is provided.
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();

    const file = formData.get("file");
    const rawArticleId = formData.get("articleId");
    const articleId =
      typeof rawArticleId === "string" && rawArticleId.trim().length > 0
        ? rawArticleId.trim()
        : null;

    if (!file || typeof file === "string") {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }

    if (articleId !== null) {
      if (!isValidUuid(articleId)) {
        return Response.json({ error: "Invalid articleId" }, { status: 400 });
      }

      const { data: existing, error: fetchError } = await supabaseAdmin
        .from("articles")
        .select("id")
        .eq("id", articleId)
        .maybeSingle();

      if (fetchError) {
        return Response.json({ error: fetchError.message }, { status: 400 });
      }

      if (!existing) {
        return Response.json({ error: "Article not found" }, { status: 404 });
      }
    }

    const validated = await validateImageUpload(file);
    if (!validated.ok) {
      return Response.json(
        { error: validated.error },
        { status: validated.status },
      );
    }

    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${validated.extension}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from("article-images")
      .upload(fileName, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      return Response.json({ error: uploadError.message }, { status: 400 });
    }

    const { data } = supabaseAdmin.storage
      .from("article-images")
      .getPublicUrl(fileName);

    const publicUrl = data.publicUrl;

    if (articleId) {
      const { error: updateError } = await supabaseAdmin
        .from("articles")
        .update({ thumbnail_url: publicUrl, updated_at: new Date().toISOString() })
        .eq("id", articleId);

      if (updateError) {
        return Response.json({ error: updateError.message }, { status: 400 });
      }
    }

    return Response.json({ success: true, url: publicUrl }, { status: 200 });
  } catch (err) {
    console.error("POST /api/admin/articles/thumbnails/upload error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}