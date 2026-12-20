import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  extractProductFlags,
  isSafeOptionalHttpUrl,
  isValidRecordId,
  pickAllowedFields,
} from "@/lib/admin/validation";

const ALLOWED_SHOP_UPDATE_FIELDS = [
  "shop_name",
  "shop_address",
  "latitude",
  "longitude",
  "description",
  "website",
  "business_hours",
  "holiday_hours",
  "area",
  "is_featured",
  "x_account_username",
  "shop_icon_url",
] as const;

// GET /api/admin/shops/[id] - Get a shop by ID
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidRecordId(id)) {
    return privateJson({ error: "Invalid shop id" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("shops")
    .select(
      `*,shop_product_flags(product_flags(id, name)),shop_photos(id, image_url), shopVideos(id, videoUrl)`,
    )
    .eq("shop_id", id)
    .maybeSingle();

  if (error) {
    console.error("GET /api/admin/shops/[id] error:", error);
    return privateJson({ error: "Failed to fetch shop." }, { status: 500 });
  }

  return privateJson({ data, error: null });
}

// PATCH /api/admin/shops/[id] - Update a shop by ID
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidRecordId(id)) {
      return Response.json({ error: "Invalid shop id" }, { status: 400 });
    }

    const body = (await req.json()) as Record<string, unknown>;

    if (!isSafeOptionalHttpUrl(body.website)) {
      return Response.json({ error: "Invalid website URL." }, { status: 400 });
    }

    const videos: string[] = Array.isArray(body.videos)
      ? body.videos.filter((u): u is string => typeof u === "string")
      : [];

    for (const url of videos) {
      if (!isSafeOptionalHttpUrl(url)) {
        return Response.json({ error: "Invalid video URL." }, { status: 400 });
      }
    }

    const uniqueFlags = extractProductFlags(body);
    const removeIcon = body.removeIcon;
    const updatePayload = pickAllowedFields(body, ALLOWED_SHOP_UPDATE_FIELDS);

    // -------- update shop --------
    const { data: shop, error } = await supabaseAdmin
      .from("shops")
      .update({
        ...updatePayload,
        ...(Boolean(removeIcon) && {
          shop_icon_url: null,
        }),
      })
      .eq("shop_id", id)
      .select()
      .single();

    if (error) {
      console.error("PATCH /api/admin/shops/[id] error:", error);
      return Response.json({ error: "Failed to update shop." }, { status: 400 });
    }

    // -------- update flags --------
    await supabaseAdmin.from("shop_product_flags").delete().eq("shop_id", id);

    if (uniqueFlags.length) {
      const { data: flagRows } = await supabaseAdmin
        .from("product_flags")
        .select("id, name")
        .in("name", uniqueFlags);

      const relations = flagRows?.map((flag: { id: string; name: string }) => ({
        shop_id: id,
        flag_id: flag.id,
      }));

      if (relations?.length) {
        await supabaseAdmin.from("shop_product_flags").insert(relations);
      }
    }

    // -------- 🎥 update videos (IMPORTANT) --------
    // 1. delete old
    await supabaseAdmin.from("shopVideos").delete().eq("shopId", id);

    // 2. insert new
    const videoRows = videos
      .filter((url) => url.trim() !== "")
      .map((url) => ({
        shopId: id,
        videoUrl: url,
        platform: "Instagram",
      }));

    if (videoRows.length) {
      await supabaseAdmin.from("shopVideos").insert(videoRows);
    }

    return Response.json({
      success: true,
      shop,
    });
  } catch (err) {
    console.error("PATCH /api/admin/shops/[id] error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}