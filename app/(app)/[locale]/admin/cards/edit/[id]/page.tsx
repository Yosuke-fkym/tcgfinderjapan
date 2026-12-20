import CardForm from "@/components/admin/cards/CardForm";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { notFound, redirect } from "next/navigation";

async function getCard(id: string) {
  if (!isValidRecordId(id)) return null;

  const { data, error } = await supabaseAdmin
    .from("cards")
    .select(`*, card_product_flags(product_flags(id, name))`)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Admin edit card load error:", error);
    return null;
  }

  return data || null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL;

  return {
    title: "Edit Card | Admin Dashboard",
    description: "Edit an existing card in the card database.",
    robots: {
      index: false,
      follow: false,
    },
    alternates: {
      canonical: `${baseUrl}/admin/cards/edit/${id}`,
    },
  };
}

export default async function EditCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requireAdmin();
  if (!auth.ok) redirect("/");

  const { id } = await params;
  const card = await getCard(id);

  if (!card) notFound();

  return <CardForm mode="edit" initialData={card} />;
}