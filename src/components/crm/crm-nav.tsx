"use client";

// The CRM's own tabs (one row; scrolls sideways on a phone).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/crm", label: "Overview" },
  { href: "/crm/accounts", label: "Accounts" },
  { href: "/crm/contacts", label: "Contacts" },
  { href: "/crm/opportunities", label: "Leads & Opportunities" },
  { href: "/crm/activities", label: "Activities" },
  { href: "/crm/delivery", label: "Delivery" },
  { href: "/crm/issues", label: "Issues" },
  { href: "/crm/reports", label: "Reports" },
];

export function CrmNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="CRM" className="relative -mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b border-border px-1">
        {TABS.map((t) => {
          const active = t.href === "/crm" ? pathname === "/crm" : pathname.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-10 items-center border-b-2 px-3 text-sm whitespace-nowrap transition",
                  active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
