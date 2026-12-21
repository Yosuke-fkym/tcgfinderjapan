import PackForm from "@/components/admin/packs/PackForm";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { isValidRecordId } from "@/lib/admin/validation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { notFound, redirect } from "next/navigation";

async function getPack(id: string) {
  if (!isValidRecordId(id)) return null;

  const { data, error } = await supabaseAdmin
    .from("packs")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Admin edit pack load error:", error);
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
    title: "Edit Pack | Admin Dashboard",
    description: "Edit an existing card pack in the card database.",
    robots: {
      index: false,
      follow: false,
    },
    alternates: {
      canonical: `${baseUrl}/admin/packs/edit/${id}`,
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
  const pack = await getPack(id);

  if (!pack) notFound();

  return <PackForm mode="edit" initialData={pack} />;
}