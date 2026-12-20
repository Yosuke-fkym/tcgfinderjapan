import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

// upload a single pack image to the bucket and save the url onto packs.image_url
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();

    const files = formData.getAll("files");
    const rawPackId = formData.get("packId");
    const packId = typeof rawPackId === "string" ? rawPackId.trim() : "";

    if (!isValidRecordId(packId)) {
      return Response.json({ error: "Invalid packId" }, { status: 400 });
    }

    const file = files[0];

    if (!file || typeof file === "string") {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("packs")
      .select("id")
      .eq("id", packId)
      .maybeSingle();

    if (fetchError) {
      console.error("POST /api/admin/packs/image lookup error:", fetchError);
      return Response.json({ error: "Failed to verify pack." }, { status: 500 });
    }

    if (!existing) {
      return Response.json({ error: "Pack not found" }, { status: 404 });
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
      .from("card_images")
      .upload(`packs/${fileName}`, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("POST /api/admin/packs/image upload error:", uploadError);
      return Response.json({ error: "Image upload failed." }, { status: 500 });
    }

    const { data } = supabaseAdmin.storage
      .from("card_images")
      .getPublicUrl(`packs/${fileName}`);

    const { error: updateError } = await supabaseAdmin
      .from("packs")
      .update({ image_url: data.publicUrl })
      .eq("id", packId);

    if (updateError) {
      console.error("POST /api/admin/packs/image update error:", updateError);
      return Response.json({ error: "Failed to save pack image." }, { status: 500 });
    }

    return Response.json({ success: true, url: data.publicUrl });
  } catch (err) {
    console.error("POST /api/admin/packs/image error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}