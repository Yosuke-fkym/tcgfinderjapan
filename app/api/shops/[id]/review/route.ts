import { createAuthClient } from "@/lib/supabase/serverAuth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { NextRequest, NextResponse } from "next/server";
import { detectLang } from "@/lib/langTranslation/util";
import { isValidRecordId } from "@/lib/admin/validation";

const MAX_REVIEW_PHOTOS = 20;

function isValidRating(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

type PublicReviewer = {
  id: string;
  name: string | null;
};

// ✅ GET → fetch reviews for a shop
export async function GET(
  req: NextRequest,
  { params }: { params: any }
) {
  const supabase = await createAuthClient();
  const { id: shopId } = await params;

  const { data, error } = await supabase
    .from("reviews")
    .select(`
      *,
      review_likes(user_id)
    `)
    .eq("shop_id", shopId)
    .order("posted_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const reviews = data ?? [];
  const userIds = Array.from(
    new Set(
      reviews
        .map((r) => r.user_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  const usersById = new Map<string, PublicReviewer>();
  if (userIds.length > 0) {
    const { data: usersData, error: usersError } = await supabaseAdmin
      .from("users")
      .select("id, name")
      .in("id", userIds);

    if (usersError) {
      console.error("Failed to fetch reviewer names:", usersError.message);
    } else {
      for (const u of usersData ?? []) {
        usersById.set(u.id, { id: u.id, name: u.name ?? null });
      }
    }
  }

  // ✅ add reviewer { id, name } (never email) and overall rating
  const formatted = reviews.map((r) => {
    const selection = r.selection_rating ?? r.rating ?? 0;
    const price = r.price_rating ?? r.rating ?? 0;

    return {
      ...r,
      user: r.user_id ? usersById.get(r.user_id) ?? null : null,
      overall_rating: (selection + price) / 2,
    };
  });

  return NextResponse.json(formatted);
}

// ✅ POST → add OR update review
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createAuthClient();
  const { id: shopId } = await params;

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (!user || userError) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidRecordId(shopId)) {
    return NextResponse.json({ error: "Invalid shop ID." }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const { rating, comment, photo_url, selection_rating, price_rating } = body as Record<string, unknown>;

  if (rating !== undefined && rating !== null && !isValidRating(rating)) {
    return NextResponse.json(
      { error: "Rating must be an integer between 1 and 5." },
      { status: 400 },
    );
  }

  // ✅ fallback for old rating
  const finalSelection = selection_rating ?? rating;
  const finalPrice = price_rating ?? rating;

  if (!isValidRating(finalSelection) || !isValidRating(finalPrice)) {
    return NextResponse.json(
      { error: "Ratings must be integers between 1 and 5." },
      { status: 400 },
    );
  }

  let validatedPhotos: string[] | undefined = undefined;
  if (photo_url !== undefined && photo_url !== null) {
    if (!Array.isArray(photo_url) || photo_url.length > MAX_REVIEW_PHOTOS) {
      return NextResponse.json(
        { error: "Invalid photo URLs." },
        { status: 400 },
      );
    }
    const sanitized: string[] = [];
    for (const item of photo_url) {
      if (!isSafeHttpUrl(item)) {
        return NextResponse.json(
          { error: "Invalid photo URL." },
          { status: 400 },
        );
      }
      sanitized.push(item.trim());
    }
    validatedPhotos = sanitized;
  }

  const safeComment = typeof comment === "string" ? comment : "";

  const { data: existing, error: existingError } = await supabase
    .from("reviews")
    .select("id")
    .eq("shop_id", shopId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingError) {
    console.error("Review lookup error:", existingError);
    return NextResponse.json(
      { error: "Failed to save review." },
      { status: 500 },
    );
  }

  let result;

  const lang = detectLang(safeComment);

  if (existing) {
    result = await supabase
      .from("reviews")
      .update({
        comment: safeComment,
        ...(validatedPhotos !== undefined ? { photo_url: validatedPhotos } : {}),
        rating: rating ?? undefined,
        selection_rating: finalSelection,
        price_rating: finalPrice,
        review_text_in_langs: {
          [lang]: safeComment,
        },
      })
      .eq("id", existing.id)
      .eq("user_id", user.id)
      .select()
      .single();
  } else {
    result = await supabase
      .from("reviews")
      .insert({
        shop_id: shopId,
        user_id: user.id,
        photo_url: validatedPhotos ?? [],
        rating: rating ?? undefined,
        comment: safeComment,
        selection_rating: finalSelection,
        price_rating: finalPrice,
        review_text_in_langs: {
          [lang]: safeComment,
        },
      })
      .select()
      .single();
  }

  if (result.error) {
    console.error("Review save error:", result.error);
    return NextResponse.json(
      { error: "Failed to save review." },
      { status: 500 },
    );
  }

  return NextResponse.json({ review: result.data });
}

// ✅ DELETE → delete review
export async function DELETE(
  req: NextRequest,
  { params }: { params: any }
) {
  const supabase = await createAuthClient();
  const { id:shopId } = await params;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { error } = await supabase
    .from("reviews")
    .delete()
    .eq("shop_id", shopId)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}