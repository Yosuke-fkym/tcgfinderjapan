import { supabaseAdmin } from "@/lib/supabase/admin";
import { isValidRecordId } from "@/lib/admin/validation";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  if (!isValidRecordId(id)) {
    return Response.json({ data: [], error: "Invalid shop id" }, { status: 400 });
  }

  // 1. current shop fetch
  const { data: shop, error: shopError } = await supabaseAdmin
    .from("shops")
    .select("shop_id, shop_address")
    .eq("shop_id", id)
    .maybeSingle();

  if (shopError) {
    console.error("GET /api/shops/[id]/related shop lookup error:", shopError);
    return Response.json({ data: [], error: "Failed to load related shops." }, { status: 500 });
  }

  if (!shop) {
    return Response.json({ data: [] });
  }

  // 2. simple area extraction with LIKE wildcard escaping
  const rawArea =
    typeof shop.shop_address === "string"
      ? shop.shop_address.split(",")[0].trim().slice(0, 100)
      : "";

  if (!rawArea) {
    return Response.json({ data: [] });
  }

  const escapedArea = escapeLikePattern(rawArea);

  // 3. related shops fetch
  const { data, error } = await supabaseAdmin
    .from("shops")
    .select("*, shop_photos(image_url)")
    .neq("shop_id", id)
    .ilike("shop_address", `%${escapedArea}%`)
    .limit(4);

  if (error) {
    console.error("GET /api/shops/[id]/related query error:", error);
    return Response.json({ data: [], error: "Failed to load related shops." }, { status: 500 });
  }

  const transformedData = (data || []).map((relatedShop) => ({
    ...relatedShop,
    images:
      relatedShop.shop_photos?.map((p: { image_url: string }) => p.image_url) ||
      [],
  }));

  return Response.json({ data: transformedData, error: null });
}