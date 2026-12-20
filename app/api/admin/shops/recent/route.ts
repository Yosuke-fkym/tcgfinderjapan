import { isShopOpen } from "@/lib/helpers/getShopStatus";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Shop } from "@/types/types";

// GET /api/admin/shops/recent
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    // 🔹 recent shops (with review count)
    const { data, error } = await supabaseAdmin
      .from("shops")
      .select(`
        *,
        reviews(count)
      `)
      .order("created_at", { ascending: false })
      .limit(5);

    if (error) {
      console.error("GET /api/admin/shops/recent error:", error);
      return privateJson({ error: "Failed to fetch recent shops." }, { status: 500 });
    }

    const formatted = data ?? [];

    // 🔹 total count
    const { count } = await supabaseAdmin
      .from("shops")
      .select("*", { count: "exact", head: true });

    // 🔹 only fetch hours columns needed by isShopOpen()
    const { data: allShops, error: allError } = await supabaseAdmin
      .from("shops")
      .select("business_hours, holiday_hours");

    if (allError) {
      console.error("GET /api/admin/shops/recent stats error:", allError);
      return privateJson({ error: "Failed to fetch shop stats." }, { status: 500 });
    }

    let opened = 0;
    let closed = 0;

    allShops?.forEach((shop) => {
      if (isShopOpen(shop as unknown as Shop)) opened++;
      else closed++;
    });

    return privateJson(
      {
        data: formatted,
        count,
        stats: {
          opened,
          closed,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("GET /api/admin/shops/recent error:", err);
    return privateJson(
      { error: "Unexpected server error" },
      { status: 500 },
    );
  }
}