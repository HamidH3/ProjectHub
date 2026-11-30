import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireCrm } from "@/lib/crm/data";
import { PageHeader } from "@/components/crm/ui";
import { ImportWizard } from "@/components/crm/import-wizard";

export const metadata: Metadata = { title: "Import tracker · CRM" };

export default async function ImportPage() {
  await requireCrm();
  const supabase = await createClient();
  const { count } = await supabase.from("crm_opportunities").select("id", { count: "exact", head: true });
  return (
    <>
      <PageHeader title="Import the sales tracker" description="Bring the Pipeline, Delivery and Issues Log sheets of the Excel tracker into the CRM." />
      <ImportWizard existingDeals={count ?? 0} />
    </>
  );
}
