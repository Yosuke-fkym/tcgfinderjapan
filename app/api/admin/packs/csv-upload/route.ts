import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import {
  isSafeOptionalHttpUrl,
  MAX_CSV_IMPORT_ROWS,
} from "@/lib/admin/validation";

function generateSlug(nameEn?: string) {
  if (!nameEn) {
    return;
  }
  const base = nameEn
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
        !isSafeOptionalHttpUrl(r?.image_url) ||
        !isSafeOptionalHttpUrl(r?.ebay_url) ||
        !isSafeOptionalHttpUrl(r?.mercari_url)
      ) {
        return Response.json(
          { error: "CSV contains an invalid URL scheme." },
          { status: 400 },
        );
      }

      const body = {
        slug: generateSlug(r.name_en),
        name_en: r.name_en,
        name_jp: r.name_jp || null,
        image_url: r.image_url || null,
        release_date: r.release_date || null,
        ebay_url: r.ebay_url || null,
        mercari_url: r.mercari_url || null,
      };

      const { error } = await supabaseAdmin.from("packs").insert(body);

      if (error) {
        console.error("POST /api/admin/packs/csv-upload error:", error);
        return Response.json({ error: "Failed to import pack row." }, { status: 500 });
      }
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("POST /api/admin/packs/csv-upload error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}