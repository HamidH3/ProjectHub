"use client";

import { PartyPopper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/components/crm/crm-provider";

export function SetUpDelivery({ opportunityId }: { opportunityId: string }) {
  const { won } = useCrm();
  return (
    <Button size="sm" variant="outline" onClick={() => void won(opportunityId)}>
      <PartyPopper className="size-4" /> Set up delivery
    </Button>
  );
}
