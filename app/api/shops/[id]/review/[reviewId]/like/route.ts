import { createAuthClient } from "@/lib/supabase/serverAuth";
import { isValidRecordId } from "@/lib/admin/validation";
import { NextRequest } from "next/server";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; reviewId: string }> }
) {
  const supabase = await createAuthClient();
  const { reviewId } = await params;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isValidRecordId(reviewId)) {
    return Response.json({ error: "Invalid review ID." }, { status: 400 });
  }

  // check existing like
  const { data: existing, error: lookupError } = await supabase
    .from("review_likes")
    .select("id")
    .eq("review_id", reviewId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (lookupError) {
    console.error("Review like lookup error:", lookupError);
    return Response.json({ error: "Failed to update like." }, { status: 500 });
  }

  if (existing) {
    // unlike
    const { data: deleted, error: deleteError } = await supabase
      .from("review_likes")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();

    if (deleteError || !deleted) {
      console.error("Review unlike error:", deleteError ?? "No row deleted");
      return Response.json({ error: "Failed to update like." }, { status: 500 });
    }

    return Response.json({ liked: false });
  }

  // like
  const { error: insertError } = await supabase
    .from("review_likes")
    .insert({
      review_id: reviewId,
      user_id: user.id,
    });

  if (insertError) {
    console.error("Review like insert error:", insertError);
    return Response.json({ error: "Failed to update like." }, { status: 500 });
  }

  return Response.json({ liked: true });
}