import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PosDisabledNotice } from "@/features/pos/PosDisabledNotice";
import { PosSalePage } from "@/features/pos/PosSalePage";
import { posRuntimeStatusOptions } from "@/features/pos/posRuntimeStatus";

function PosEntryPage() {
  const status = useQuery(posRuntimeStatusOptions);
  if (status.data?.enabled !== true) return <PosDisabledNotice />;
  return <PosSalePage documentType={status.data.documentType} />;
}

export const Route = createFileRoute("/_protected/pos/")({ component: PosEntryPage });
