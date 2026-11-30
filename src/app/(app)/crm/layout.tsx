import { getCrmPeople, requireCrm } from "@/lib/crm/data";
import { CrmProvider } from "@/components/crm/crm-provider";
import { CrmNav } from "@/components/crm/crm-nav";

// The CRM: company-wide (not per project). Only admins and people an admin
// has switched "CRM" on for can open it (and the database enforces the same).
export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCrm();
  const people = await getCrmPeople();
  return (
    <CrmProvider meId={user.id} isAdmin={user.role === "admin"} people={people}>
      <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6">
        <CrmNav />
        <div className="mt-5">{children}</div>
      </div>
    </CrmProvider>
  );
}
