import { supabaseAdmin } from "@/lib/supabase/admin";
import { createAuthClient } from "@/lib/supabase/serverAuth";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

const MAX_REVIEW_IMAGE_FILES = 5;

// Called by authenticated regular users in ReviewForm.tsx (sends `files` only; no shopId).
export async function POST(req: Request) {
  try {
    const supabase = await createAuthClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return Response.json({ error: "Authentication required." }, { status: 401 });
    }

    const formData = await req.formData();
    const files = formData
      .getAll("files")
      .filter((f): f is File => typeof f !== "string");

    if (files.length === 0) {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }

    if (files.length > MAX_REVIEW_IMAGE_FILES) {
      return Response.json(
        { error: `Maximum ${MAX_REVIEW_IMAGE_FILES} images per upload.` },
        { status: 400 },
      );
    }

    // Validate every file before uploading any to storage.
    const validatedFiles = [];
    for (const file of files) {
      const validated = await validateImageUpload(file);
      if (!validated.ok) {
        return Response.json(
          { error: validated.error },
          { status: validated.status },
        );
      }
      validatedFiles.push(validated);
    }

    const uploadedUrls: string[] = [];

    for (const validated of validatedFiles) {
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${validated.extension}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from("review_images")
        .upload(fileName, validated.buffer, {
          contentType: validated.mimeType,
          upsert: false,
        });

      if (uploadError) {
        console.error("POST /api/admin/shops/review-image upload error:", uploadError);
        return Response.json({ error: "Image upload failed." }, { status: 500 });
      }

      const { data } = supabaseAdmin.storage
        .from("review_images")
        .getPublicUrl(fileName);

      if (!data?.publicUrl) {
        return Response.json(
          { error: "Could not get public URL" },
          { status: 400 },
        );
      }

      uploadedUrls.push(data.publicUrl);
    }

    return Response.json({ success: true, data: uploadedUrls });
  } catch (err) {
    console.error("POST /api/admin/shops/review-image error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}