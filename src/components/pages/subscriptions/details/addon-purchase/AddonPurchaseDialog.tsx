import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Banknote,
  CalendarDays,
  Check,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  Sparkles,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ToastMessage } from "@/components/global/ToastMessage";
import { cn } from "@/lib/utils";
import { usePurchaseSubscriptionAddonMutation } from "@/hooks/useSubscriptionAddonPurchase";
import {
  addonPlanName,
  addonPurchaseErrorMessage,
  daysLabel,
  defaultDurationDays,
  findQuote,
  formatSar,
  isPlanPurchasable,
  makeAddonPurchaseIdempotencyKey,
  unitsLabel,
} from "@/lib/subscriptionAddonPurchase";
import type {
  AddonPurchaseOptions,
  AddonPurchasePaymentMethod,
  AddonPurchasePlanOption,
} from "@/types/subscriptionAddonPurchaseTypes";

interface AddonPurchaseDialogProps {
  subscriptionId: string;
  options: AddonPurchaseOptions;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAddonPlanId?: string | null;
}

export function AddonPurchaseDialog({
  subscriptionId,
  options,
  open,
  onOpenChange,
  initialAddonPlanId = null,
}: AddonPurchaseDialogProps) {
  const plans = options.addonPlans;
  const firstPurchasable = plans.find(isPlanPurchasable) ?? plans[0] ?? null;

  const [addonPlanId, setAddonPlanId] = useState<string | null>(null);
  const [quantityPerDay, setQuantityPerDay] = useState(1);
  const [days, setDays] = useState<number | null>(null);
  const [method, setMethod] = useState<AddonPurchasePaymentMethod>("cash");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // One key per exact request: a retry after a network error re-sends the same
  // key, so the backend can never credit the balance or record cash twice.
  const requestRef = useRef<{ signature: string; key: string } | null>(null);

  const { mutateAsync, isPending } = usePurchaseSubscriptionAddonMutation();

  const selectPlan = (plan: AddonPurchasePlanOption | null) => {
    if (!plan) return;
    const qty = plan.quantityPerDayLocked ? plan.quantityPerDay : 1;
    setAddonPlanId(plan.addonPlanId);
    setQuantityPerDay(qty);
    setDays(defaultDurationDays(plan, qty));
    setErrorMessage(null);
  };

  useEffect(() => {
    if (!open) return;
    const initial = plans.find((plan) => plan.addonPlanId === initialAddonPlanId) ?? firstPurchasable;
    selectPlan(initial);
    setMethod("cash");
    requestRef.current = null;
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const plan = plans.find((row) => row.addonPlanId === addonPlanId) ?? null;
  const duration = plan?.durations.find((row) => row.days === days);
  const quote = findQuote(duration, quantityPerDay);
  const currentRemaining = plan?.balance?.remainingQty ?? 0;
  const canSubmit = Boolean(plan && quote && quote.allowed && !plan.blockedReason && options.canPurchase && !isPending);

  const signature = useMemo(
    () => JSON.stringify([addonPlanId, days, quantityPerDay, method, quote?.totalHalala]),
    [addonPlanId, days, quantityPerDay, method, quote?.totalHalala]
  );

  const changeQuantity = (next: number) => {
    if (!plan || plan.quantityPerDayLocked) return;
    const clamped = Math.min(Math.max(1, next), plan.maxPerDay);
    setQuantityPerDay(clamped);
    const currentQuote = findQuote(duration, clamped);
    if (!currentQuote?.allowed) setDays(defaultDurationDays(plan, clamped));
    setErrorMessage(null);
  };

  const handleSubmit = async () => {
    if (!plan || !quote || !canSubmit) return;
    if (!requestRef.current || requestRef.current.signature !== signature) {
      requestRef.current = { signature, key: makeAddonPurchaseIdempotencyKey() };
    }
    setErrorMessage(null);
    try {
      const response = await mutateAsync({
        subscriptionId,
        idempotencyKey: requestRef.current.key,
        payload: {
          addonPlanId: plan.addonPlanId,
          days: quote.days,
          quantityPerDay: quote.quantityPerDay,
          payment: { method, collectedAmountHalala: quote.totalHalala },
        },
      });
      const remaining = response.data.balance?.remainingQty;
      ToastMessage(
        `تمت إضافة ${addonPlanName(plan)} (${unitsLabel(quote.units)})${
          typeof remaining === "number" ? ` — الرصيد الآن ${remaining}` : ""
        }`,
        "success"
      );
      requestRef.current = null;
      onOpenChange(false);
    } catch (error) {
      const message = addonPurchaseErrorMessage(error);
      setErrorMessage(message);
      ToastMessage(message, "error");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Sparkles className="size-5 text-primary" />
            إضافة اشتراك إضافة
          </DialogTitle>
          <DialogDescription className="leading-6">
            يُضاف رصيد للعميل ويُخصم تلقائيًا مع وجباته في كل يوم استلام حتى ينتهي، ولا يلزم أن تكون الأيام متتالية.
            {options.validityEndDate ? (
              <>
                {" "}صالح حتى نهاية الاشتراك{" "}
                <span className="font-semibold text-foreground">{options.validityEndDate}</span>
                {" "}(متبقي {daysLabel(options.daysLeft)}).
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="addon-plan-heading" className="flex flex-col gap-3">
            <StepTitle id="addon-plan-heading" step={1} title="اختر الإضافة" />
            <div role="radiogroup" aria-labelledby="addon-plan-heading" className="grid gap-3 sm:grid-cols-2">
              {plans.map((row) => {
                const selected = row.addonPlanId === addonPlanId;
                const purchasable = isPlanPurchasable(row);
                return (
                  <button
                    key={row.addonPlanId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!purchasable || isPending}
                    onClick={() => selectPlan(row)}
                    className={cn(
                      "relative flex flex-col items-start gap-1 rounded-xl border p-3 text-right transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40 hover:bg-muted/40",
                      !purchasable && "cursor-not-allowed opacity-60 hover:border-border hover:bg-transparent"
                    )}
                  >
                    {selected ? (
                      <span className="absolute left-3 top-3 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-3.5" />
                      </span>
                    ) : null}
                    <span className="pl-7 font-semibold">{addonPlanName(row)}</span>
                    {row.owned && row.balance ? (
                      <span className="text-xs text-muted-foreground">
                        مشترك حاليًا · الرصيد المتبقي{" "}
                        <span className="font-semibold text-foreground">{row.balance.remainingQty}</span>
                        {" "}· {row.quantityPerDay} يوميًا
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">اشتراك جديد · حتى {row.maxPerDay} يوميًا</span>
                    )}
                    {row.blockedReasonAr ? (
                      <span className="text-xs text-destructive">{row.blockedReasonAr}</span>
                    ) : !purchasable ? (
                      <span className="text-xs text-destructive">لا توجد مدة متاحة لما تبقى من الاشتراك</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>

          {plan ? (
            <>
              <section aria-labelledby="addon-qty-heading" className="flex flex-col gap-3">
                <StepTitle id="addon-qty-heading" step={2} title="الكمية اليومية" />
                {plan.quantityPerDayLocked ? (
                  <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                    <span className="font-semibold text-foreground">{plan.quantityPerDay} يوميًا</span>
                    {" "}— نفس كمية اشتراك العميل الحالي، ويُضاف الرصيد الجديد إليه.
                  </p>
                ) : (
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="تقليل الكمية"
                      onClick={() => changeQuantity(quantityPerDay - 1)}
                      disabled={quantityPerDay <= 1 || isPending}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <output aria-live="polite" className="min-w-16 text-center text-lg font-bold">
                      {quantityPerDay}
                      <span className="mr-1 text-sm font-normal text-muted-foreground">يوميًا</span>
                    </output>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="زيادة الكمية"
                      onClick={() => changeQuantity(quantityPerDay + 1)}
                      disabled={quantityPerDay >= plan.maxPerDay || isPending}
                    >
                      <Plus className="size-4" />
                    </Button>
                    <span className="text-xs text-muted-foreground">الحد الأقصى {plan.maxPerDay}</span>
                  </div>
                )}
              </section>

              <section aria-labelledby="addon-duration-heading" className="flex flex-col gap-3">
                <StepTitle id="addon-duration-heading" step={3} title="مدة اشتراك الإضافة" />
                <div role="radiogroup" aria-labelledby="addon-duration-heading" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {plan.durations.map((row) => {
                    const rowQuote = findQuote(row, quantityPerDay);
                    const selected = row.days === days;
                    const allowed = Boolean(rowQuote?.allowed);
                    return (
                      <button
                        key={row.days}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={!allowed || isPending}
                        title={rowQuote?.reasonAr ?? undefined}
                        onClick={() => {
                          setDays(row.days);
                          setErrorMessage(null);
                        }}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-xl border px-3 py-3 transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40 hover:bg-muted/40",
                          !allowed && "cursor-not-allowed opacity-50 hover:border-border hover:bg-transparent"
                        )}
                      >
                        <span className="flex items-center gap-1 text-sm font-semibold">
                          <CalendarDays className="size-4 text-muted-foreground" />
                          {daysLabel(row.days)}
                        </span>
                        <span className="text-base font-bold">{rowQuote ? formatSar(rowQuote.totalHalala) : "—"}</span>
                        {!allowed ? (
                          <span className="text-center text-[11px] leading-4 text-destructive">أكبر من المتبقي</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {quote && !quote.allowed ? (
                  <p className="text-xs text-destructive">{quote.reasonAr}</p>
                ) : null}
              </section>

              <section aria-labelledby="addon-payment-heading" className="flex flex-col gap-3">
                <StepTitle id="addon-payment-heading" step={4} title="طريقة الدفع" />
                <div role="radiogroup" aria-labelledby="addon-payment-heading" className="grid grid-cols-2 gap-3">
                  {(options.paymentMethodOptions.length
                    ? options.paymentMethodOptions
                    : [
                        { method: "cash" as const, key: "cash", label: "Cash", labelAr: "كاش" },
                        { method: "visa" as const, key: "visa", label: "Visa", labelAr: "فيزا" },
                      ]
                  ).map((row) => {
                    const selected = row.method === method;
                    const Icon = row.method === "cash" ? Banknote : CreditCard;
                    return (
                      <button
                        key={row.key}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={isPending}
                        onClick={() => setMethod(row.method)}
                        className={cn(
                          "flex items-center justify-center gap-2 rounded-xl border px-3 py-3 font-semibold transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                          selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40 hover:bg-muted/40"
                        )}
                      >
                        <Icon className="size-5" />
                        {row.labelAr}
                      </button>
                    );
                  })}
                </div>
              </section>

              {quote ? (
                <section
                  aria-label="ملخص الشراء"
                  className="grid gap-3 rounded-xl border border-primary/20 bg-gradient-to-l from-primary/10 via-primary/5 to-background p-4 sm:grid-cols-3"
                >
                  <SummaryItem label="يُضاف للرصيد" value={unitsLabel(quote.units)} />
                  <SummaryItem
                    label="الرصيد"
                    value={
                      <span>
                        {currentRemaining}
                        <span className="mx-1 text-muted-foreground">←</span>
                        <span className="text-primary">{quote.balanceAfter}</span>
                      </span>
                    }
                  />
                  <SummaryItem label="الإجمالي" value={formatSar(quote.totalHalala)} emphasis />
                </section>
              ) : null}
            </>
          ) : (
            <p className="rounded-lg bg-muted/50 p-4 text-center text-sm text-muted-foreground">
              لا توجد إضافات متاحة للشراء حاليًا.
            </p>
          )}

          {errorMessage ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2 pt-2 sm:justify-start">
          <Button
            type="button"
            size="lg"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="w-full gap-2 font-bold sm:w-auto"
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {isPending
              ? "جاري التنفيذ..."
              : quote
                ? `تأكيد تحصيل ${formatSar(quote.totalHalala)} ${method === "cash" ? "كاش" : "فيزا"}`
                : "تأكيد الشراء"}
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)} disabled={isPending}>
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StepTitle({ id, step, title }: { id: string; step: number; title: string }) {
  return (
    <h3 id={id} className="flex items-center gap-2 text-sm font-bold">
      <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs text-primary">{step}</span>
      {title}
    </h3>
  );
}

function SummaryItem({ label, value, emphasis = false }: { label: string; value: React.ReactNode; emphasis?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("font-bold", emphasis ? "text-xl text-primary" : "text-base")}>{value}</span>
    </div>
  );
}
