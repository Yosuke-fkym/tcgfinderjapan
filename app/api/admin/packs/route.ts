import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  isSafeOptionalHttpUrl,
  isValidRecordId,
  parsePaginationParams,
  sanitizeSearchFilter,
} from "@/lib/admin/validation";

// GET /api/admin/packs
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const s = sanitizeSearchFilter(searchParams.get("search"));
  const { page, pageSize, from, to } = parsePaginationParams(
    searchParams.get("page"),
    searchParams.get("pageSize"),
    20,
  );

  let query = supabaseAdmin.from("packs").select("*", { count: "exact" });

  if (s !== "") {
    query = query.or(`name_en.ilike.%${s}%,name_jp.ilike.%${s}%`);
  }

  const { data, error, count } = await query
    .order("release_date", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("GET /api/admin/packs error:", error);
    return privateJson({ error: "Failed to fetch packs." }, { status: 500 });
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

// POST /api/admin/packs
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();

    if (
      !isSafeOptionalHttpUrl(body.ebay_url) ||
      !isSafeOptionalHttpUrl(body.mercari_url) ||
      !isSafeOptionalHttpUrl(body.image_url)
    ) {
      return Response.json({ error: "Invalid URL format." }, { status: 400 });
    }

    const { data: pack, error } = await supabaseAdmin
      .from("packs")
      .insert({
        slug: body.slug,
        name_en: body.name_en,
        name_jp: body.name_jp,
        image_url: body.image_url,
        release_date: body.release_date,
        ebay_url: body.ebay_url,
        mercari_url: body.mercari_url,
      })
      .select()
      .single();

    if (error) {
      console.error("POST /api/admin/packs error:", error);
      return Response.json(
        { error: "Pack creation failed." },
        { status: 400 },
      );
    }

    return Response.json(
      {
        success: true,
        pack,
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("POST /api/admin/packs error:", err);
    return Response.json(
      { error: "Server error" },
      { status: 500 },
    );
  }
}

// DELETE /api/admin/packs
export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { pack_id } = await req.json();

    if (!isValidRecordId(pack_id)) {
      return Response.json({ error: "Invalid pack_id" }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("packs")
      .delete()
      .eq("id", pack_id);

    if (error) {
      console.error("DELETE /api/admin/packs error:", error);
      return Response.json({ error: "Failed to delete pack." }, { status: 500 });
    }

    return Response.json({
      success: true,
    });
  } catch (err) {
    console.error("DELETE /api/admin/packs error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}