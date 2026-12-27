import { useQuery } from "@tanstack/react-query";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Loader2, Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { buildDeliverySlip, getChefChoiceCards, type DeliverySlipChoices } from "@/lib/deliverySlip";
import {
  getPendingSlipAddons,
  type DeliverySlipAddonChoices,
  type PendingSlipAddon,
} from "@/lib/deliverySlipAddons";
import {
  deliverySlipDayQueryOptions,
  findSubscriptionDelivery,
  getDeliverySubscriptionId,
  recallSlipChoices,
  rememberSlipChoices,
} from "@/lib/deliverySlipDays";
import {
  deliverySlipMealMenuQueryOptions,
  type DeliverySlipMealChoice,
  type DeliverySlipMealChoices,
} from "@/lib/deliverySlipMealChoices";
import type { UnifiedQueueItem } from "@/types/dashboardOpsTypes";
import { printDeliverySlip } from "./printDeliverySlip";

const EMPTY_CHOICE: DeliverySlipMealChoice = { protein: "", carbs: [] };

const shiftDay = (date: string, days: number) => format(addDays(parseISO(date), days), "yyyy-MM-dd");

function ChoiceSelect({
  label,
  emptyLabel,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  emptyLabel: string;
  value: string;
  options: string[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-bold text-muted-foreground">
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border bg-background px-2 text-sm font-semibold text-foreground disabled:opacity-60"
      >
        <option value="">{emptyLabel}</option>
        {(value && !options.includes(value) ? [value, ...options] : options).map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function Notice({ children, onRetry }: { children: React.ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold">
      {children}
      {onRetry ? <Button size="sm" variant="outline" onClick={onRetry}>إعادة المحاولة</Button> : null}
    </div>
  );
}

export function DeliverySlipPrintButton({ item }: { item: UnifiedQueueItem }) {
  const [open, setOpen] = useState(false);
  const hasOptions = Boolean(getDeliverySubscriptionId(item)) || getChefChoiceCards(item).length > 0;

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => (hasOptions ? setOpen(true) : printDeliverySlip(item))}
        className="min-h-10"
      >
        <Printer className="ml-1.5 h-3.5 w-3.5" />
        طباعة للمندوب
      </Button>
      {hasOptions ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto text-right sm:max-w-xl">
            <DeliverySlipForm item={item} onClose={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function DeliverySlipForm({ item, onClose }: { item: UnifiedQueueItem; onClose: () => void }) {
  const cardDate = item.context.date || "";
  const subscriptionId = getDeliverySubscriptionId(item);
  const [date, setDate] = useState(cardDate);
  const isCardDay = date === cardDate;
  const otherDay = useQuery({
    ...deliverySlipDayQueryOptions(date),
    enabled: !isCardDay && Boolean(subscriptionId),
  });
  const day = isCardDay
    ? item
    : otherDay.data && subscriptionId
      ? findSubscriptionDelivery(otherDay.data, subscriptionId)
      : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>ورقة التوصيل</DialogTitle>
        <DialogDescription className="text-right">
          {item.customer?.name ? `${item.customer.name} — ` : ""}
          للطباعة فقط، ولا يغيّر الطلب. أي وجبة تتركها تُطبع «اختيار الشيف».
        </DialogDescription>
      </DialogHeader>

      {subscriptionId && cardDate ? (
        <div className="grid gap-1">
          <label htmlFor="delivery-slip-day" className="text-xs font-bold text-muted-foreground">
            يوم التوصيل
          </label>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" aria-label="اليوم السابق" className="size-10 shrink-0" onClick={() => setDate(shiftDay(date, -1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <input
              id="delivery-slip-day"
              type="date"
              value={date}
              onChange={(event) => event.target.value && setDate(event.target.value)}
              className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm font-semibold"
            />
            <Button size="icon" variant="outline" aria-label="اليوم التالي" className="size-10 shrink-0" onClick={() => setDate(shiftDay(date, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      {day ? (
        <DayMealsForm key={day.id} item={day} onClose={onClose} />
      ) : otherDay.isError ? (
        <Notice onRetry={() => void otherDay.refetch()}>تعذر تحميل توصيل هذا اليوم.</Notice>
      ) : otherDay.isPending ? (
        <p role="status" className="flex items-center gap-2 p-3 text-sm font-semibold text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          جار تحميل اليوم...
        </p>
      ) : (
        <Notice>لا يوجد توصيل مسجل لهذا العميل في هذا اليوم. اختر يومًا آخر.</Notice>
      )}
    </>
  );
}

/** Mounted per delivery day, so each day keeps its own picks. */
function DayMealsForm({ item, onClose }: { item: UnifiedQueueItem; onClose: () => void }) {
  const [choices, setChoices] = useState(() => recallSlipChoices(item));
  const update = (next: DeliverySlipChoices) => {
    rememberSlipChoices(item, next);
    setChoices(next);
  };
  const cards = getChefChoiceCards(item);
  const pendingAddons = getPendingSlipAddons(item);
  const slip = buildDeliverySlip(item);

  return (
    <>
      {cards.length ? (
        <MealChoicesForm
          cards={cards}
          choices={choices.meals ?? {}}
          onChange={(meals) => update({ ...choices, meals })}
        />
      ) : (
        <p className="rounded-lg border p-3 text-sm font-semibold">
          {slip.meals.length
            ? `وجبات هذا اليوم محددة: ${slip.meals.map(({ name, quantity }) => (quantity > 1 ? `${name} ×${quantity}` : name)).join("، ")}`
            : slip.itemsMessage || "لا توجد وجبات مسجلة لهذا اليوم."}
        </p>
      )}
      {slip.addons.length ? (
        <p className="rounded-lg border p-3 text-sm font-semibold">
          إضافات اليوم: {slip.addons.map(({ name, quantity }) => (quantity > 1 ? `${name} ×${quantity}` : name)).join("، ")}
        </p>
      ) : null}
      {pendingAddons.length ? (
        <AddonChoicesForm
          addons={pendingAddons}
          choices={choices.addons ?? {}}
          onChange={(addons) => update({ ...choices, addons })}
        />
      ) : null}
      <Button
        onClick={() => {
          onClose();
          printDeliverySlip(item, choices);
        }}
        className="min-h-11 w-full font-bold"
      >
        <Printer className="ml-1.5 h-4 w-4" />
        طباعة
      </Button>
    </>
  );
}

function AddonChoicesForm({
  addons,
  choices,
  onChange,
}: {
  addons: PendingSlipAddon[];
  choices: DeliverySlipAddonChoices;
  onChange: (choices: DeliverySlipAddonChoices) => void;
}) {
  return (
    <fieldset className="rounded-lg border p-3">
      <legend className="px-1 text-sm font-bold">اشتراكات إضافية لم يُحدد صنفها</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {addons.map(({ key, label, products }) => (
          <ChoiceSelect
            key={key}
            label={label}
            emptyLabel={products.length ? "لم يُحدد الصنف" : "لا توجد أصناف مسجلة"}
            value={choices[key] ?? ""}
            options={products}
            disabled={!products.length}
            onChange={(product) => onChange({ ...choices, [key]: product })}
          />
        ))}
      </div>
    </fieldset>
  );
}

function MealChoicesForm({
  cards,
  choices,
  onChange,
}: {
  cards: ReturnType<typeof getChefChoiceCards>;
  choices: DeliverySlipMealChoices;
  onChange: (choices: DeliverySlipMealChoices) => void;
}) {
  const menu = useQuery(deliverySlipMealMenuQueryOptions);
  const proteins = menu.data?.proteins ?? [];
  const carbs = menu.data?.carbs ?? [];
  const unavailable = menu.isError || (menu.isSuccess && !proteins.length && !carbs.length);

  return (
    <>
      {unavailable ? (
        <Notice onRetry={() => void menu.refetch()}>
          تعذر تحميل قائمة الوجبات. يمكنك الطباعة باختيار الشيف.
        </Notice>
      ) : null}

      <div className="grid gap-3">
        {cards.map((card, index) => {
          const choice = choices[card.key] ?? EMPTY_CHOICE;
          const update = (next: Partial<DeliverySlipMealChoice>) =>
            onChange({ ...choices, [card.key]: { ...choice, ...next } });
          const [firstCarb = "", secondCarb = ""] = choice.carbs;
          return (
            <fieldset key={card.key} className="rounded-lg border p-3">
              <legend className="px-1 text-sm font-bold">الوجبة {index + 1}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <ChoiceSelect
                  label="البروتين"
                  emptyLabel={menu.isPending ? "جار التحميل..." : "اختيار الشيف"}
                  value={choice.protein}
                  options={proteins}
                  disabled={!proteins.length}
                  onChange={(protein) => update({ protein })}
                />
                <ChoiceSelect
                  label="الكارب"
                  emptyLabel="بدون تحديد"
                  value={firstCarb}
                  options={carbs}
                  disabled={!carbs.length}
                  onChange={(carb) =>
                    update({ carbs: carb ? [carb, secondCarb === carb ? "" : secondCarb].filter(Boolean) : [] })
                  }
                />
                <ChoiceSelect
                  label="كارب ثانٍ"
                  emptyLabel="بدون"
                  value={secondCarb}
                  options={carbs.filter((carb) => carb !== firstCarb)}
                  disabled={!firstCarb}
                  onChange={(carb) => update({ carbs: [firstCarb, carb].filter(Boolean) })}
                />
              </div>
            </fieldset>
          );
        })}
      </div>
    </>
  );
}
