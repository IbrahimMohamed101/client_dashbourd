import { useState } from "react";
import { AlertCircle, Banknote, CreditCard, PackagePlus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubscriptionAddonPurchaseOptionsQuery } from "@/hooks/useSubscriptionAddonPurchase";
import {
  addonPlanName,
  daysLabel,
  formatSar,
  isPlanPurchasable,
} from "@/lib/subscriptionAddonPurchase";
import type {
  AddonPurchaseHistoryRow,
  AddonPurchasePlanOption,
} from "@/types/subscriptionAddonPurchaseTypes";
import { AddonPurchaseDialog } from "./AddonPurchaseDialog";

interface AddonPurchaseSectionProps {
  subscriptionId: string;
  /** Container (multi-package) subscription: balance is deducted by hand from the delivery board. */
  isStacked?: boolean;
}

/**
 * Sell an add-on subscription (salad / juice / snack ...) on top of the active
 * base subscription, and show what the customer already has left.
 */
export function AddonPurchaseSection({ subscriptionId, isStacked = false }: AddonPurchaseSectionProps) {
  const { data, isLoading, isError, refetch, isFetching } =
    useSubscriptionAddonPurchaseOptionsQuery(subscriptionId);
  const [open, setOpen] = useState(false);
  const [initialPlanId, setInitialPlanId] = useState<string | null>(null);

  const options = data?.data;
  const ownedPlans = options?.addonPlans.filter((plan) => plan.owned) ?? [];
  const hasPurchasablePlan = Boolean(options?.addonPlans.some(isPlanPurchasable));
  const canOpen = Boolean(options?.canPurchase && hasPurchasablePlan);

  const openDialog = (addonPlanId: string | null = null) => {
    setInitialPlanId(addonPlanId);
    setOpen(true);
  };

  return (
    <section
      aria-labelledby="addon-purchase-title"
      className="flex flex-col gap-4 rounded-2xl border border-primary/20 bg-gradient-to-l from-primary/10 via-primary/5 to-background p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <PackagePlus className="size-6" />
          </div>
          <div>
            <h2 id="addon-purchase-title" className="text-lg font-bold">
              اشتراكات الإضافات
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              أضف سلطة أو عصير أو سناك لمدة محددة على نفس الاشتراك، ويُخصم الرصيد تلقائيًا مع الوجبات.
            </p>
            {isStacked ? (
              <p className="mt-2 text-xs font-medium text-amber-700">
                اشتراك مجمع: الرصيد بيتخصم يدويًا من لوحة التوصيل بعد قفل طلب اليوم.
              </p>
            ) : null}
          </div>
        </div>
        <Button
          size="lg"
          onClick={() => openDialog()}
          disabled={!canOpen}
          className="w-full gap-2 px-6 font-bold shadow-sm sm:w-auto"
        >
          <PackagePlus className="size-5" />
          إضافة اشتراك إضافة
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
      ) : isError || !options ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="size-4" />
          تعذر تحميل اشتراكات الإضافات.
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="gap-1">
            <RefreshCw className="size-3.5" />
            إعادة المحاولة
          </Button>
        </div>
      ) : (
        <>
          {!options.canPurchase && options.blockedReasonAr ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{options.blockedReasonAr}</p>
          ) : options.canPurchase && !hasPurchasablePlan ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
              لا توجد مدة إضافة تناسب الأيام المتبقية ({daysLabel(options.daysLeft)}).
            </p>
          ) : null}

          {ownedPlans.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {ownedPlans.map((plan) => (
                <OwnedAddonBalance
                  key={plan.addonPlanId}
                  plan={plan}
                  onTopUp={options.canPurchase && isPlanPurchasable(plan) ? () => openDialog(plan.addonPlanId) : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">لا يوجد لدى العميل اشتراك إضافة حاليًا.</p>
          )}

          {options.purchases.length ? <PurchaseHistory rows={options.purchases} /> : null}

          <AddonPurchaseDialog
            subscriptionId={subscriptionId}
            options={options}
            open={open}
            onOpenChange={setOpen}
            initialAddonPlanId={initialPlanId}
          />
        </>
      )}
    </section>
  );
}

function OwnedAddonBalance({ plan, onTopUp }: { plan: AddonPurchasePlanOption; onTopUp?: () => void }) {
  const balance = plan.balance;
  const purchased = balance?.purchasedQty ?? 0;
  const remaining = balance?.remainingQty ?? 0;
  const reserved = balance?.reservedQty ?? 0;
  const used = balance?.consumedQty ?? 0;
  const percent = purchased > 0 ? Math.round((remaining / purchased) * 100) : 0;

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-background p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{addonPlanName(plan)}</span>
        <span className="text-xs text-muted-foreground">{plan.quantityPerDay} يوميًا</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-bold text-primary">{remaining}</span>
        <span className="text-sm text-muted-foreground">متبقي من {purchased}</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={`الرصيد المتبقي من ${addonPlanName(plan)}`}
        aria-valuemin={0}
        aria-valuemax={purchased}
        aria-valuenow={remaining}
      >
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          مستخدم {used}
          {reserved ? ` · محجوز لأيام قادمة ${reserved}` : ""}
        </span>
        {onTopUp ? (
          <Button variant="link" size="sm" className="h-auto p-0 text-xs font-semibold" onClick={onTopUp}>
            تجديد الرصيد
          </Button>
        ) : null}
      </div>
      {plan.blockedReasonAr ? <span className="text-xs text-destructive">{plan.blockedReasonAr}</span> : null}
    </div>
  );
}

function PurchaseHistory({ rows }: { rows: AddonPurchaseHistoryRow[] }) {
  return (
    <details className="group rounded-xl border bg-background">
      <summary className="cursor-pointer list-none px-3 py-2 text-sm font-semibold marker:hidden">
        سجل مشتريات الإضافات ({rows.length})
      </summary>
      <ul className="divide-y border-t">
        {rows.map((row) => {
          const Icon = row.method === "visa" ? CreditCard : Banknote;
          return (
            <li key={row.paymentId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                <Icon className="size-4 text-muted-foreground" />
                <span className="font-medium">{row.addonPlanName?.ar || row.addonPlanName?.en || row.category}</span>
                <span className="text-muted-foreground">
                  · {daysLabel(row.days)} × {row.quantityPerDay}
                </span>
                {!row.applied ? (
                  <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700">قيد الإكمال</span>
                ) : null}
              </span>
              <span className="flex items-center gap-3 text-muted-foreground">
                <span className="font-semibold text-foreground">{formatSar(row.amountHalala)}</span>
                {row.paidAt ? (
                  <time dateTime={row.paidAt}>{new Date(row.paidAt).toLocaleDateString("ar-SA-u-ca-gregory")}</time>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
