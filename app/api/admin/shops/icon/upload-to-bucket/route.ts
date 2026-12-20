import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { validateImageUpload } from "@/lib/articles/uploadValidation";

const MAX_ICON_FILES = 1;

// upload icons to bucket and save the url to shop table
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

    if (files.length > MAX_ICON_FILES) {
      return Response.json({ error: "Only 1 icon file allowed." }, { status: 400 });
    }

    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("shops")
      .select("shop_id")
      .eq("shop_id", shopId)
      .maybeSingle();

    if (fetchError) {
      console.error("POST /api/admin/shops/icon lookup error:", fetchError);
      return Response.json({ error: "Failed to verify shop." }, { status: 500 });
    }

    if (!existing) {
      return Response.json({ error: "Shop not found" }, { status: 404 });
    }

    for (const file of files) {
      const validated = await validateImageUpload(file);
      if (!validated.ok) {
        return Response.json(
          { error: validated.error },
          { status: validated.status },
        );
      }

      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${validated.extension}`;

      const { error } = await supabaseAdmin.storage
        .from("shop-images")
        .upload(`icons/${fileName}`, validated.buffer, {
          contentType: validated.mimeType,
          upsert: false,
        });

      if (error) {
        console.error("POST /api/admin/shops/icon upload error:", error);
        return Response.json({ error: "Icon upload failed." }, { status: 500 });
      }

      const { data } = supabaseAdmin.storage
        .from("shop-images")
        .getPublicUrl(`icons/${fileName}`);

      const { error: updateError } = await supabaseAdmin
        .from("shops")
        .update({
          shop_icon_url: data.publicUrl,
        })
        .eq("shop_id", shopId);

      if (updateError) {
        console.error("POST /api/admin/shops/icon update error:", updateError);
        return Response.json({ error: "Failed to save shop icon." }, { status: 500 });
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/shops/icon error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}