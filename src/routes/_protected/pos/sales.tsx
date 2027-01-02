import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PosDisabledNotice } from "@/features/pos/PosDisabledNotice";
import { PosSalesPage } from "@/features/pos/PosSalesPage";
import { posRuntimeStatusOptions } from "@/features/pos/posRuntimeStatus";

function PosSalesEntryPage() {
  const status = useQuery(posRuntimeStatusOptions);
  if (status.isPending) return null;
  return status.data?.enabled === true ? <PosSalesPage /> : <PosDisabledNotice />;
}

export const Route = createFileRoute("/_protected/pos/sales")({ component: PosSalesEntryPage });
