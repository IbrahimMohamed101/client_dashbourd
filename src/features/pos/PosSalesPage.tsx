import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { fetchPosCatalog, posCatalogKey } from "./catalogApi";
import { PosInvoiceHistory } from "./PosInvoiceHistory";

/** The sales log on its own page, for a manager who never opens the till. */
export function PosSalesPage() {
  const navigate = useNavigate();
  const catalog = useQuery({ queryKey: posCatalogKey, queryFn: fetchPosCatalog });
  return (
    <div className="px-4 lg:px-6">
      {catalog.data ? (
        <PosInvoiceHistory catalog={catalog.data} onSale={() => void navigate({ to: "/pos" })} />
      ) : (
        <section dir="rtl" role="status" className="rounded-xl border p-5 text-right">
          <p>{catalog.isError ? "سجل المبيعات محملش. اتأكد من النت وجرّب تاني." : "جاري تحميل سجل المبيعات…"}</p>
          {catalog.isError && <Button type="button" className="mt-3 min-h-11" onClick={() => void catalog.refetch()}>إعادة المحاولة</Button>}
        </section>
      )}
    </div>
  );
}
