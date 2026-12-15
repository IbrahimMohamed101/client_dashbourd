import { useState } from "react";
import { CheckCircle2, Cookie, MinusCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useDeductDeliveryAddonMutation } from "@/hooks/useCourierDeliveriesQuery";
import type { DeliveryAddonBalance } from "@/types/dashboardOpsTypes";

type Props = {
  subscriptionDayId: string | null | undefined;
  customerName?: string | null;
  addons: DeliveryAddonBalance[];
};

function todayStatus(addon: DeliveryAddonBalance) {
  if (addon.todayConsumedQty >= addon.quantityPerDay) {
    return {
      text: "اتخصمت حصة اليوم",
      className: "text-emerald-700 dark:text-emerald-300",
    };
  }
  if (addon.todayReservedQty > 0) {
    return {
      text: "محجوزة لليوم — تتخصم عند التسليم أو بالزر",
      className: "text-amber-700 dark:text-amber-300",
    };
  }
  return null;
}

export function DeliveryAddonBalances({ subscriptionDayId, customerName, addons }: Props) {
  const deduct = useDeductDeliveryAddonMutation();
  const [pending, setPending] = useState<DeliveryAddonBalance | null>(null);

  if (!addons.length) return null;

  const confirm = () => {
    if (!pending?.balanceBucketId || !subscriptionDayId) return;
    deduct.mutate(
      { subscriptionDayId, balanceBucketId: pending.balanceBucketId },
      { onSettled: () => setPending(null) }
    );
  };

  return (
    <div
      className="mb-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20"
      aria-label="اشتراكات الإضافات"
    >
      <div className="mb-2 flex items-center gap-1.5">
        <Cookie className="size-4 text-amber-600" aria-hidden />
        <span className="text-xs font-black text-amber-800 dark:text-amber-200">
          اشتراكات الإضافات
        </span>
      </div>

      <ul className="space-y-2">
        {addons.map((addon) => {
          const status = todayStatus(addon);
          const total = Math.max(addon.totalQty, addon.remainingQty + addon.reservedQty + addon.consumedQty);
          const used = addon.consumedQty;
          const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
          const isThisPending = deduct.isPending && pending?.balanceBucketId === addon.balanceBucketId;
          return (
            <li key={addon.balanceBucketId ?? addon.label} className="rounded-lg border bg-background p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{addon.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    المتبقي{" "}
                    <span className="font-black text-foreground">{addon.remainingQty + addon.reservedQty}</span>
                    {" "}من {total}
                    {addon.quantityPerDay > 1 ? ` · ${addon.quantityPerDay} يوميًا` : ""}
                  </p>
                </div>
                {addon.canDeduct ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 gap-1 bg-amber-600 text-white hover:bg-amber-700"
                    disabled={deduct.isPending || !subscriptionDayId}
                    onClick={() => setPending(addon)}
                  >
                    <MinusCircle className="size-3.5" aria-hidden />
                    {isThisPending ? "جارٍ الخصم..." : "خصم حصة اليوم"}
                  </Button>
                ) : addon.todayConsumedQty >= addon.quantityPerDay ? (
                  <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label="تم الخصم" />
                ) : null}
              </div>

              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
              </div>

              {status ? (
                <p className={`mt-1.5 text-[11px] font-bold ${status.className}`}>{status.text}</p>
              ) : !addon.canDeduct && addon.blockReasonAr ? (
                <p className="mt-1.5 text-[11px] font-semibold text-muted-foreground">{addon.blockReasonAr}</p>
              ) : null}
            </li>
          );
        })}
      </ul>

      <AlertDialog open={Boolean(pending)} onOpenChange={(open) => (!open && !deduct.isPending ? setPending(null) : null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>خصم حصة اليوم؟</AlertDialogTitle>
            <AlertDialogDescription>
              هيتخصم {pending?.quantityPerDay ?? 1} من رصيد «{pending?.label}»
              {customerName ? ` للعميل ${customerName}` : ""}. الخصم ده هو نفس حصة اليوم، ومش هيتخصم تاني عند التسليم.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deduct.isPending}>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              disabled={deduct.isPending}
              onClick={(event) => {
                event.preventDefault();
                confirm();
              }}
            >
              تأكيد الخصم
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
