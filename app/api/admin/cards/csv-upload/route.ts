import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  isSafeOptionalHttpUrl,
  MAX_CSV_IMPORT_ROWS,
} from "@/lib/admin/validation";

function generateSlug(cardName?: string) {
  if (!cardName) {
    return;
  }
  const base = `${cardName.replace(" ", "-").toLocaleLowerCase()}`
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return base || undefined;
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

    for (const r of rows) {
      if (
        !isSafeOptionalHttpUrl(r?.ebay_raw_url) ||
        !isSafeOptionalHttpUrl(r?.ebay_slab_url) ||
        !isSafeOptionalHttpUrl(r?.mercari_raw_url) ||
        !isSafeOptionalHttpUrl(r?.mercari_slab_url)
      ) {
        return Response.json(
          { error: "CSV contains an invalid URL scheme." },
          { status: 400 },
        );
      }

      const body = {
        card_name: r.card_name,
        pack_name: r.pack_name,
        card_number: r.card_number,
        illustrator_name: r.illustrator_name,
        slug: r.slug?.trim() || generateSlug(r.card_name),
        ebay_raw_url: r.ebay_raw_url || null,
        ebay_slab_url: r.ebay_slab_url || null,
        mercari_raw_url: r.mercari_raw_url || null,
        mercari_slab_url: r.mercari_slab_url || null,
      };

      const { error } = await supabaseAdmin.from("cards").insert(body);

      if (error) {
        console.error("POST /api/admin/cards/csv-upload error:", error);
        return Response.json({ error: "Failed to import card row." }, { status: 500 });
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/cards/csv-upload error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}