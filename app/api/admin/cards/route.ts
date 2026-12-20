import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  extractProductFlags,
  isSafeOptionalHttpUrl,
  isValidRecordId,
  parsePaginationParams,
  sanitizeSearchFilter,
} from "@/lib/admin/validation";

const CARD_URL_FIELDS = [
  "ebay_raw_url",
  "ebay_slab_url",
  "mercari_raw_url",
  "mercari_slab_url",
] as const;

// GET /api/admin/cards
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

  let query = supabaseAdmin.from("cards").select("*", { count: "exact" });

  // Search across English name, Japanese name, and card number
  if (s !== "") {
    query = query.or(`card_name.ilike.%${s}%,card_number.ilike.%${s}%`);
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    console.error("GET /api/admin/cards error:", error);
    return privateJson({ error: "Failed to fetch cards." }, { status: 500 });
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

// POST /api/admin/cards
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();

    for (const field of CARD_URL_FIELDS) {
      if (!isSafeOptionalHttpUrl(body[field])) {
        return Response.json(
          { error: `Invalid URL for ${field}` },
          { status: 400 },
        );
      }
    }

    const flags = extractProductFlags(body);

    // ✅ Create card
    const { data: card, error: cardError } = await supabaseAdmin
      .from("cards")
      .insert({
        card_name: body.card_name,
        pack_name: body.pack_name,
        slug: body.slug,
        card_number: body.card_number,
        illustrator_name: body.illustrator_name,
        article_id: body.article_id,
        ebay_raw_url: body.ebay_raw_url,
        ebay_slab_url: body.ebay_slab_url,
        mercari_raw_url: body.mercari_raw_url,
        mercari_slab_url: body.mercari_slab_url,
      })
      .select()
      .single();

    if (cardError || !card) {
      console.error("POST /api/admin/cards error:", cardError);
      return Response.json(
        { error: "Card creation failed" },
        { status: 400 },
      );
    }

    // ✅ Insert flags
    if (flags.length) {
      const { data: flagRows } = await supabaseAdmin
        .from("product_flags")
        .select("id,name")
        .in("name", flags);

      const relations = flagRows?.map((flag: { id: string; name: string }) => ({
        card_id: card.id,
        product_flag_id: flag.id,
      }));

      if (relations?.length) {
        await supabaseAdmin.from("card_product_flags").insert(relations);
      }
    }

    return Response.json({ success: true, card }, { status: 200 });
  } catch (err) {
    console.error("POST /api/admin/cards error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}

// DELETE /api/admin/cards
export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { card_id } = await req.json();

    if (!isValidRecordId(card_id)) {
      return Response.json({ error: "Invalid card_id" }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("cards")
      .delete()
      .eq("id", card_id);

    if (error) {
      console.error("DELETE /api/admin/cards error:", error);
      return Response.json({ error: "Failed to delete card." }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/cards error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}