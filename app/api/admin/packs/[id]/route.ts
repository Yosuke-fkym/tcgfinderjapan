import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import {
  isSafeOptionalHttpUrl,
  isValidRecordId,
  pickAllowedFields,
} from "@/lib/admin/validation";

const ALLOWED_PACK_UPDATE_FIELDS = [
  "slug",
  "name_en",
  "name_jp",
  "image_url",
  "release_date",
  "ebay_url",
  "mercari_url",
] as const;

// GET /api/admin/packs/[id]
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidRecordId(id)) {
    return privateJson({ error: "Invalid pack id" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("packs")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("GET /api/admin/packs/[id] error:", error);
    return privateJson({ error: "Failed to fetch pack." }, { status: 500 });
  }

  return privateJson({
    data,
    error: null,
  });
}

// PATCH /api/admin/packs/[id]
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidRecordId(id)) {
      return Response.json({ error: "Invalid pack id" }, { status: 400 });
    }

    const body = (await req.json()) as Record<string, unknown>;

    if (
      !isSafeOptionalHttpUrl(body.ebay_url) ||
      !isSafeOptionalHttpUrl(body.mercari_url) ||
      !isSafeOptionalHttpUrl(body.image_url)
    ) {
      return Response.json({ error: "Invalid URL format." }, { status: 400 });
    }

    const removeImage = body.removeImage;
    const updatePayload = pickAllowedFields(body, ALLOWED_PACK_UPDATE_FIELDS);

    const { data: pack, error } = await supabaseAdmin
      .from("packs")
      .update({
        ...updatePayload,
        ...(Boolean(removeImage) && {
          image_url: null,
        }),
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("PATCH /api/admin/packs/[id] error:", error);
      return Response.json(
        { error: "Failed to update pack." },
        { status: 400 },
      );
    }

    return Response.json({
      success: true,
      pack,
    });
  } catch (err) {
    console.error("PATCH /api/admin/packs/[id] error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}