import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { privateJson } from "@/lib/http/privateResponse";
import { isValidRecordId } from "@/lib/admin/validation";

const ALLOWED_REPORT_STATUSES = new Set(["pending", "resolved", "dismissed"]);

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const { data, error } = await supabaseAdmin
    .from("review_reports")
    .select(`
      id,
      reason,
      created_at,
      review_id,
      user_id,
      status,
      review: reviews (
        id,
        shop_id,
        user_id,
        comment,
        rating,
        photo_url,
        posted_at,
        review_text_in_langs
      )
    `)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("GET /api/admin/shops/review-reports error:", error);
    return privateJson({ error: "Failed to fetch review reports." }, { status: 500 });
  }

  return privateJson(data);
}

// Admin action to delete the review and mark the report as resolved
export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { reviewId, reportId } = await req.json();

    if (!isValidRecordId(reviewId) || !isValidRecordId(reportId)) {
      return NextResponse.json({ error: "Invalid reviewId or reportId" }, { status: 400 });
    }

    const { error: deleteReviewError } = await supabaseAdmin
      .from("reviews")
      .delete()
      .eq("id", reviewId);

    if (deleteReviewError) {
      console.error("DELETE /api/admin/shops/review-reports error:", deleteReviewError);
      return NextResponse.json({ error: "Failed to delete review." }, { status: 500 });
    }

    // Mark report as resolved if it was not removed by ON DELETE CASCADE.
    const { error: resolveError } = await supabaseAdmin
      .from("review_reports")
      .update({ status: "resolved" })
      .eq("id", reportId);

    if (resolveError) {
      console.error("DELETE /api/admin/shops/review-reports status update error:", resolveError);
      return NextResponse.json(
        { error: "Review deleted, but failed to update report status." },
        { status: 500 },
      );
    }

    return NextResponse.json({ message: "Review deleted and report resolved" });
  } catch (err) {
    console.error("DELETE /api/admin/shops/review-reports error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { reportId, status } = await req.json();

    if (!isValidRecordId(reportId)) {
      return NextResponse.json({ error: "Invalid reportId" }, { status: 400 });
    }

    if (typeof status !== "string" || !ALLOWED_REPORT_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("review_reports")
      .update({ status })
      .eq("id", reportId);

    if (error) {
      console.error("POST /api/admin/shops/review-reports error:", error);
      return NextResponse.json({ error: "Failed to update report." }, { status: 500 });
    }

    return NextResponse.json({ message: "Report marked as " + status });
  } catch (err) {
    console.error("POST /api/admin/shops/review-reports error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}