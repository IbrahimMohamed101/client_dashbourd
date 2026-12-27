import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getChefChoiceCards } from "@/lib/deliverySlip";
import {
  deliverySlipMealMenuQueryOptions,
  type DeliverySlipMealChoice,
  type DeliverySlipMealChoices,
} from "@/lib/deliverySlipMealChoices";
import type { UnifiedQueueItem } from "@/types/dashboardOpsTypes";
import { printDeliverySlip } from "./printDeliverySlip";

const EMPTY_CHOICE: DeliverySlipMealChoice = { protein: "", carbs: [] };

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
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

export function DeliverySlipPrintButton({ item }: { item: UnifiedQueueItem }) {
  const [open, setOpen] = useState(false);
  // Kept while the board is open, so a reprint does not start from scratch.
  const [choices, setChoices] = useState<DeliverySlipMealChoices>({});
  const chefCards = getChefChoiceCards(item);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => (chefCards.length ? setOpen(true) : printDeliverySlip(item))}
        className="min-h-10"
      >
        <Printer className="ml-1.5 h-3.5 w-3.5" />
        طباعة للمندوب
      </Button>
      {chefCards.length ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent dir="rtl" className="text-right sm:max-w-xl">
            <MealChoicesForm
              cards={chefCards}
              choices={choices}
              onChange={setChoices}
              onPrint={() => {
                setOpen(false);
                printDeliverySlip(item, choices);
              }}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function MealChoicesForm({
  cards,
  choices,
  onChange,
  onPrint,
}: {
  cards: ReturnType<typeof getChefChoiceCards>;
  choices: DeliverySlipMealChoices;
  onChange: (choices: DeliverySlipMealChoices) => void;
  onPrint: () => void;
}) {
  const menu = useQuery(deliverySlipMealMenuQueryOptions);
  const proteins = menu.data?.proteins ?? [];
  const carbs = menu.data?.carbs ?? [];
  const unavailable = menu.isError || (menu.isSuccess && !proteins.length && !carbs.length);

  return (
    <>
      <DialogHeader>
        <DialogTitle>وجبات الورقة</DialogTitle>
        <DialogDescription className="text-right">
          اختياري وللطباعة فقط، ولا يغيّر الطلب. أي وجبة تتركها تُطبع «اختيار الشيف».
        </DialogDescription>
      </DialogHeader>

      {unavailable ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold">
          تعذر تحميل قائمة الوجبات. يمكنك الطباعة باختيار الشيف.
          <Button size="sm" variant="outline" onClick={() => void menu.refetch()}>إعادة المحاولة</Button>
        </div>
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

      <Button onClick={onPrint} className="min-h-11 w-full font-bold">
        <Printer className="ml-1.5 h-4 w-4" />
        طباعة
      </Button>
    </>
  );
}
