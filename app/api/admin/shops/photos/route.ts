import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isSafeOptionalHttpUrl, isValidRecordId } from "@/lib/admin/validation";

// POST /api/admin/shops/photos - Add a new shop photo
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const shopId = body?.shop_id;
    const imageUrl = body?.image_url;

    if (!isValidRecordId(shopId)) {
      return Response.json({ error: "Invalid shop_id." }, { status: 400 });
    }

    if (typeof imageUrl !== "string" || !imageUrl.trim() || !isSafeOptionalHttpUrl(imageUrl)) {
      return Response.json({ error: "Invalid image_url." }, { status: 400 });
    }

    const { error } = await supabaseAdmin.from("shop_photos").insert({
      shop_id: shopId,
      image_url: imageUrl.trim(),
    });

    if (error) {
      console.error("POST /api/admin/shops/photos error:", error);
      return Response.json({ error: "Failed to add shop photo." }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/shops/photos error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
