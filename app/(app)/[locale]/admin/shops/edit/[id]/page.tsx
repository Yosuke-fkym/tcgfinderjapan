import ShopForm from "@/components/admin/shops/ShopForm";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { notFound, redirect } from "next/navigation";

async function getShop(id: string) {
  if (!isValidRecordId(id)) return null;

  const { data, error } = await supabaseAdmin
    .from("shops")
    .select(
      `*,shop_product_flags(product_flags(id, name)),shop_photos(id, image_url), shopVideos(id, videoUrl)`,
    )
    .eq("shop_id", id)
    .maybeSingle();

  if (error) {
    console.error("Admin edit shop load error:", error);
    return null;
  }

  return data;
}

export default async function EditShopPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requireAdmin();
  if (!auth.ok) redirect("/");

  const { id } = await params;
  const shop = await getShop(id);

  if (!shop) notFound();

  return (
    <div className="max-w-3xl px-0 sm:px-4">
      <ShopForm initialData={shop} mode="edit" />
    </div>
  );
}
