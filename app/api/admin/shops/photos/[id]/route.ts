import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";

// DELETE /api/admin/shops/photos/[id] - Delete a shop photo by ID
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;

    if (!isValidRecordId(id)) {
      return Response.json({ error: "Invalid photo id." }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("shop_photos")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("DELETE /api/admin/shops/photos/[id] error:", error);
      return Response.json({ error: "Failed to delete shop photo." }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/shops/photos/[id] error:", err);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
