import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabase/serverAuth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isValidRecordId } from "@/lib/admin/validation";

const MAX_REPORT_REASON_LENGTH = 500;
const AUTO_FLAG_THRESHOLD = 3;

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; reviewId: string }> },
) {
  try {
    const supabase = await createAuthClient();

    // 🔐 Get user
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (!user || userError) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { id: shopId, reviewId } = await params;

    if (!isValidRecordId(shopId) || !isValidRecordId(reviewId)) {
      return NextResponse.json(
        { error: "Invalid shop or review ID" },
        { status: 400 },
      );
    }

    const body = await req.json().catch(() => null);
    const rawReason = typeof body?.reason === "string" ? body.reason.trim() : "";
    const reason = rawReason ? rawReason.slice(0, MAX_REPORT_REASON_LENGTH) : null;

    // Ensure the target review exists and belongs to the shop in the route.
    const { data: review, error: reviewError } = await supabaseAdmin
      .from("reviews")
      .select("id")
      .eq("id", reviewId)
      .eq("shop_id", shopId)
      .maybeSingle();

    if (reviewError) {
      console.error("Report review lookup error:", reviewError);
      return NextResponse.json(
        { error: "Failed to submit report" },
        { status: 500 },
      );
    }

    if (!review) {
      return NextResponse.json(
        { error: "Review not found" },
        { status: 404 },
      );
    }

    // 🚫 Check duplicate report
    const { data: existingReport, error: existingError } = await supabase
      .from("review_reports")
      .select("id")
      .eq("review_id", reviewId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (existingError) {
      console.error("Report duplicate lookup error:", existingError);
      return NextResponse.json(
        { error: "Failed to submit report" },
        { status: 500 },
      );
    }

    if (existingReport) {
      return NextResponse.json(
        { error: "Already reported" },
        { status: 409 },
      );
    }

    // 📝 Insert report (always using the route param reviewId, never body.review_id)
    const { error: insertError } = await supabase
      .from("review_reports")
      .insert({
        review_id: reviewId,
        user_id: user.id,
        reason,
      });

    if (insertError) {
      // PostgreSQL unique violation error code
      if (insertError.code === "23505") {
        return NextResponse.json(
          { error: "Already reported" },
          { status: 409 },
        );
      }

      console.error("Report insert error:", insertError);
      return NextResponse.json(
        { error: "Failed to submit report" },
        { status: 500 },
      );
    }

    // 🔥 Auto-flag logic uses supabaseAdmin so user-scoped RLS doesn't hide other users' reports.
    const { count, error: countError } = await supabaseAdmin
      .from("review_reports")
      .select("id", { count: "exact", head: true })
      .eq("review_id", reviewId);

    if (countError) {
      console.error("Report count error:", countError);
    } else if ((count ?? 0) >= AUTO_FLAG_THRESHOLD) {
      const { error: flagError } = await supabaseAdmin
        .from("reviews")
        .update({ is_flagged: true })
        .eq("id", reviewId);

      if (flagError) {
        console.error("Auto-flag update error:", flagError);
      }
    }

    return NextResponse.json(
      { message: "Report submitted successfully" },
      { status: 200 },
    );
  } catch (err) {
    console.error("REPORT ERROR:", err);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 },
    );
  }
}