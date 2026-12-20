import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

// upload a single card image to the bucket and save the url onto cards.card_image
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();

    const files = formData.getAll("files");
    const rawCardId = formData.get("cardId");
    const cardId = typeof rawCardId === "string" ? rawCardId.trim() : "";

    if (!isValidRecordId(cardId)) {
      return Response.json({ error: "Invalid cardId" }, { status: 400 });
    }

    // Card only ever has one image, so just take the first file.
    const file = files[0];

    if (!file || typeof file === "string") {
      return Response.json({ error: "No file provided" }, { status: 400 });
    }

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("cards")
      .select("id")
      .eq("id", cardId)
      .maybeSingle();

    if (fetchError) {
      console.error("POST /api/admin/cards/image lookup error:", fetchError);
      return Response.json({ error: "Failed to verify card." }, { status: 500 });
    }

    if (!existing) {
      return Response.json({ error: "Card not found" }, { status: 404 });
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
      .upload(fileName, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("POST /api/admin/cards/image upload error:", uploadError);
      return Response.json({ error: "Image upload failed." }, { status: 500 });
    }

    const { data } = supabaseAdmin.storage
      .from("card_images")
      .getPublicUrl(fileName);

    const { error: updateError } = await supabaseAdmin
      .from("cards")
      .update({ card_image: data.publicUrl })
      .eq("id", cardId);

    if (updateError) {
      console.error("POST /api/admin/cards/image update error:", updateError);
      return Response.json({ error: "Failed to save card image." }, { status: 500 });
    }

    return Response.json({ success: true, url: data.publicUrl });
  } catch (err) {
    console.error("POST /api/admin/cards/image error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}