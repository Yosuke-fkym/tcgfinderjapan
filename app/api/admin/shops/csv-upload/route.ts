import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  isSafeOptionalHttpUrl,
  MAX_CSV_IMPORT_ROWS,
} from "@/lib/admin/validation";

type ShopCsvRow = Record<string, string | undefined>;

function parseBusinessHours(row: ShopCsvRow) {
  const parseDay = (open?: string, close?: string) => {
    if (!open || open === "--:--") {
      return { closed: true };
    }
    return {
      open,
      close,
      closed: false,
    };
  };

  return {
    月曜日: parseDay(row.monday_open, row.monday_close),
    火曜日: parseDay(row.tuesday_open, row.tuesday_close),
    水曜日: parseDay(row.wednesday_open, row.wednesday_close),
    木曜日: parseDay(row.thursday_open, row.thursday_close),
    金曜日: parseDay(row.friday_open, row.friday_close),
    土曜日: parseDay(row.saturday_open, row.saturday_close),
    日曜日: parseDay(row.sunday_open, row.sunday_close),
  };
}

function parseHoliday(row: ShopCsvRow) {
  if (row["holiday_open"] && row["holiday_close"]) {
    return {
      open: row["holiday_open"],
      close: row["holiday_close"],
    };
  }
  return null;
}

// 🔥 NEW: reels parser
function parseReels(row: ShopCsvRow) {
  if (!row.reels) return [];

  return row.reels
    .split("|")
    .map((url: string) => url.trim())
    .filter(Boolean);
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const rows = await req.json();

    if (!Array.isArray(rows) || rows.length === 0) {
      return Response.json(
        { error: "CSV payload must be a non-empty array." },
        { status: 400 },
      );
    }

    if (rows.length > MAX_CSV_IMPORT_ROWS) {
      return Response.json(
        { error: `Maximum ${MAX_CSV_IMPORT_ROWS} rows per import.` },
        { status: 400 },
      );
    }

    for (const r of rows as ShopCsvRow[]) {
      if (!isSafeOptionalHttpUrl(r?.website)) {
        return Response.json(
          { error: "CSV contains an invalid website URL." },
          { status: 400 },
        );
      }

      const videos = parseReels(r);
      for (const url of videos) {
        if (!isSafeOptionalHttpUrl(url)) {
          return Response.json(
            { error: "CSV contains an invalid reel URL." },
            { status: 400 },
          );
        }
      }

      const lat = r.latitude !== undefined ? parseFloat(r.latitude) : NaN;
      const lng = r.longitude !== undefined ? parseFloat(r.longitude) : NaN;

      const body = {
        shop_name: r.shop_name,
        shop_address: r.shop_address,
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lng) ? lng : null,
        website: r.website,
        description: r.description,
        x_account_username: r.x_account_username,
        business_hours: parseBusinessHours(r),
        holiday_hours: parseHoliday(r),
        area: r.area?.toLowerCase(),
      };

      // 🟢 insert shop
      const { data: shop, error } = await supabaseAdmin
        .from("shops")
        .insert(body)
        .select()
        .single();

      if (error || !shop) {
        console.error("POST /api/admin/shops/csv-upload error:", error);
        return Response.json({ error: "Failed to import shop row." }, { status: 500 });
      }

      // 🟣 insert reels into shopVideos
      if (videos.length) {
        const videoRows = videos.map((url: string) => ({
          shopId: shop.shop_id,
          videoUrl: url,
          platform: "Instagram",
        }));

        const { error: videoError } = await supabaseAdmin
          .from("shopVideos")
          .insert(videoRows);

        if (videoError) {
          console.error("POST /api/admin/shops/csv-upload video error:", videoError);
          return Response.json(
            { error: "Failed to import shop videos." },
            { status: 500 },
          );
        }
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/shops/csv-upload error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}