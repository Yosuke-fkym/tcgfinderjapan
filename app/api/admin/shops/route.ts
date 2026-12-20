import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  extractProductFlags,
  isSafeOptionalHttpUrl,
  isValidRecordId,
  parsePaginationParams,
} from "@/lib/admin/validation";

// GET /api/admin/shops
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const area = searchParams.get("area");
  const { page, pageSize, from, to } = parsePaginationParams(
    searchParams.get("page"),
    searchParams.get("pageSize"),
    20,
  );

  let query = supabaseAdmin
    .from("shops")
    .select(
      `
      *,
      reviews(count)
    `,
      { count: "exact" },
    );

  // Area filter
  if (area && area !== "ALL") {
    query = query.eq("area", area);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("GET /api/admin/shops error:", error);
    return privateJson({ error: "Failed to fetch shops." }, { status: 500 });
  }

  return privateJson({
    data,
    count,
    page,
    pageSize,
    totalPages: Math.ceil((count ?? 0) / pageSize),
    error: null,
  });
}

// POST /api/admin/shops
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as Record<string, unknown>;

    if (!isSafeOptionalHttpUrl(body.website)) {
      return Response.json({ error: "Invalid website URL." }, { status: 400 });
    }

    const flags = extractProductFlags(body);
    const videos: string[] = Array.isArray(body.videos)
      ? body.videos.filter((u): u is string => typeof u === "string")
      : [];

    for (const url of videos) {
      if (!isSafeOptionalHttpUrl(url)) {
        return Response.json({ error: "Invalid video URL." }, { status: 400 });
      }
    }

    // ✅ 1. Create shop
    const { data: shop, error: shopError } = await supabaseAdmin
      .from("shops")
      .insert({
        shop_name: body.shop_name,
        shop_address: body.shop_address,
        latitude: body.latitude,
        longitude: body.longitude,
        description: body.description,
        website: body.website,
        business_hours: body.business_hours,
        holiday_hours: body.holiday_hours,
        area: body.area,
        is_featured: body.is_featured,
        x_account_username: body.x_account_username,
      })
      .select()
      .single();

    if (shopError || !shop) {
      console.error("POST /api/admin/shops error:", shopError);
      return Response.json(
        { error: "Shop creation failed" },
        { status: 400 },
      );
    }

    // ✅ 2. Insert videos
    if (videos.length) {
      const videoRows = videos
        .filter((url) => url.trim() !== "")
        .map((url) => ({
          shopId: shop.shop_id,
          videoUrl: url,
          platform: "Instagram",
        }));

      if (videoRows.length) {
        await supabaseAdmin.from("shopVideos").insert(videoRows);
      }
    }

    // ✅ 3. Insert flags
    if (flags.length) {
      const { data: flagRows } = await supabaseAdmin
        .from("product_flags")
        .select("id,name")
        .in("name", flags);

      const relations = flagRows?.map((flag: { id: string; name: string }) => ({
        shop_id: shop.shop_id,
        flag_id: flag.id,
      }));

      if (relations?.length) {
        await supabaseAdmin.from("shop_product_flags").insert(relations);
      }
    }

    return Response.json({ success: true, shop }, { status: 200 });
  } catch (err) {
    console.error("POST /api/admin/shops error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

// PATCH /api/admin/shops
export async function PATCH(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const shop_id = body.shop_id;

    if (!isValidRecordId(shop_id)) {
      return Response.json({ error: "Invalid shop_id." }, { status: 400 });
    }

    if (!isSafeOptionalHttpUrl(body.website)) {
      return Response.json({ error: "Invalid website URL." }, { status: 400 });
    }

    const videos = Array.isArray(body.videos)
      ? body.videos.filter((u): u is string => typeof u === "string")
      : undefined;

    if (videos) {
      for (const url of videos) {
        if (!isSafeOptionalHttpUrl(url)) {
          return Response.json({ error: "Invalid video URL." }, { status: 400 });
        }
      }
    }

    // ✅ 1. Update shop
    const { error: updateError } = await supabaseAdmin
      .from("shops")
      .update({
        shop_name: body.shop_name,
        shop_address: body.shop_address,
        latitude: body.latitude,
        longitude: body.longitude,
        description: body.description,
        website: body.website,
        is_featured: body.is_featured,
        business_hours: body.business_hours,
        holiday_hours: body.holiday_hours,
        x_account_username: body.x_account_username,
        area: body.area,
      })
      .eq("shop_id", shop_id);

    if (updateError) {
      console.error("PATCH /api/admin/shops error:", updateError);
      return Response.json(
        { error: "Failed to update shop." },
        { status: 400 },
      );
    }

    // ✅ 2. Replace videos (delete + insert)
    if (videos) {
      await supabaseAdmin
        .from("shopVideos")
        .delete()
        .eq("shopId", shop_id);

      const videoRows = videos
        .filter((url) => url.trim() !== "")
        .map((url) => ({
          shopId: shop_id,
          videoUrl: url,
          platform: "Instagram",
        }));

      if (videoRows.length) {
        await supabaseAdmin.from("shopVideos").insert(videoRows);
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("PATCH /api/admin/shops error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/admin/shops
export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { shop_id } = await req.json();

    if (!isValidRecordId(shop_id)) {
      return Response.json({ error: "Invalid shop_id." }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("shops")
      .delete()
      .eq("shop_id", shop_id);

    if (error) {
      console.error("DELETE /api/admin/shops error:", error);
      return Response.json({ error: "Failed to delete shop." }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/shops error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}