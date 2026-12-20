import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

const MAX_SHOP_PHOTO_FILES = 10;

// upload photos to bucket and save the url to shop_photos table
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();

    const files = formData
      .getAll("files")
      .filter((f): f is File => typeof f !== "string");
    const rawShopId = formData.get("shopId");
    const shopId = typeof rawShopId === "string" ? rawShopId.trim() : "";

    if (!isValidRecordId(shopId)) {
      return Response.json({ error: "Invalid shopId" }, { status: 400 });
    }

    if (files.length === 0) {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }

    if (files.length > MAX_SHOP_PHOTO_FILES) {
      return Response.json(
        { error: `Maximum ${MAX_SHOP_PHOTO_FILES} photos per upload.` },
        { status: 400 },
      );
    }

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("shops")
      .select("shop_id")
      .eq("shop_id", shopId)
      .maybeSingle();

    if (fetchError) {
      console.error("POST /api/admin/shops/photos/upload lookup error:", fetchError);
      return Response.json({ error: "Failed to verify shop." }, { status: 500 });
    }

    if (!existing) {
      return Response.json({ error: "Shop not found" }, { status: 404 });
    }

    // Validate all files before uploading any of them.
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

    for (const validated of validatedFiles) {
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${validated.extension}`;

      const { error } = await supabaseAdmin.storage
        .from("shop-images")
        .upload(fileName, validated.buffer, {
          contentType: validated.mimeType,
          upsert: false,
        });

      if (error) {
        console.error("POST /api/admin/shops/photos/upload error:", error);
        return Response.json({ error: "Photo upload failed." }, { status: 500 });
      }

      const { data } = supabaseAdmin.storage
        .from("shop-images")
        .getPublicUrl(fileName);

      const { error: insertError } = await supabaseAdmin
        .from("shop_photos")
        .insert({
          shop_id: shopId,
          image_url: data.publicUrl,
        });

      if (insertError) {
        console.error("POST /api/admin/shops/photos/upload db error:", insertError);
        return Response.json({ error: "Failed to save shop photo." }, { status: 500 });
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/shops/photos/upload error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}