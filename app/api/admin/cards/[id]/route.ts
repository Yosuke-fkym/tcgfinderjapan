import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  extractProductFlags,
  isSafeOptionalHttpUrl,
  isValidRecordId,
  pickAllowedFields,
} from "@/lib/admin/validation";

const ALLOWED_CARD_UPDATE_FIELDS = [
  "card_name",
  "pack_name",
  "slug",
  "card_number",
  "illustrator_name",
  "article_id",
  "ebay_raw_url",
  "ebay_slab_url",
  "mercari_raw_url",
  "mercari_slab_url",
  "card_image",
] as const;

const CARD_URL_FIELDS = [
  "ebay_raw_url",
  "ebay_slab_url",
  "mercari_raw_url",
  "mercari_slab_url",
] as const;

// GET /api/admin/cards/[id] - Get a card by ID
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidRecordId(id)) {
    return privateJson({ error: "Invalid card id" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("cards")
    .select(`*, card_product_flags(product_flags(id, name))`)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("GET /api/admin/cards/[id] error:", error);
    return privateJson({ error: "Failed to fetch card." }, { status: 500 });
  }

  return privateJson({ data, error: null });
}

// PATCH /api/admin/cards/[id] - Update a card by ID
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidRecordId(id)) {
      return Response.json({ error: "Invalid card id" }, { status: 400 });
    }

    const body = (await req.json()) as Record<string, unknown>;

    for (const field of CARD_URL_FIELDS) {
      if (!isSafeOptionalHttpUrl(body[field])) {
        return Response.json(
          { error: `Invalid URL for ${field}` },
          { status: 400 },
        );
      }
    }

    const uniqueFlags = extractProductFlags(body);
    const removeImage = body.removeImage;
    const updatePayload = pickAllowedFields(body, ALLOWED_CARD_UPDATE_FIELDS);

    // -------- update card --------
    const { data: card, error } = await supabaseAdmin
      .from("cards")
      .update({
        ...updatePayload,
        ...(Boolean(removeImage) && {
          card_image: null,
        }),
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("PATCH /api/admin/cards/[id] error:", error);
      return Response.json({ error: "Failed to update card." }, { status: 400 });
    }

    // -------- update flags --------
    const { error: deleteFlagsError } = await supabaseAdmin
      .from("card_product_flags")
      .delete()
      .eq("card_id", id);

    if (deleteFlagsError) {
      console.error("PATCH /api/admin/cards/[id] flag delete error:", deleteFlagsError);
      return Response.json({ error: "Failed to update card flags." }, { status: 500 });
    }

    if (uniqueFlags.length) {
      const { data: flagRows } = await supabaseAdmin
        .from("product_flags")
        .select("id, name")
        .in("name", uniqueFlags);

      const relations = flagRows?.map((flag: { id: string; name: string }) => ({
        card_id: id,
        product_flag_id: flag.id,
      }));

      if (relations?.length) {
        await supabaseAdmin.from("card_product_flags").insert(relations);
      }
    }

    return Response.json({
      success: true,
      card,
    });
  } catch (err) {
    console.error("PATCH /api/admin/cards/[id] error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}