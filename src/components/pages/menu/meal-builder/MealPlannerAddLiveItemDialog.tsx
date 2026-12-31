import { useState } from "react";
import { Loader2, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAddLiveItemMutation } from "@/hooks/menu/useMealPlannerLiveItems";
import type {
  AddLiveItemPayload,
  LiveCard,
} from "@/utils/fetchMealPlannerLiveItems";

const NUTRITION_FIELDS = [
  ["calories", "السعرات"],
  ["proteinGrams", "بروتين (جم)"],
  ["carbGrams", "كارب (جم)"],
  ["fatGrams", "دهون (جم)"],
] as const;

type NutritionKey = (typeof NUTRITION_FIELDS)[number][0];

export function MealPlannerAddLiveItemDialog({
  card,
  onClose,
  onAdded,
}: {
  card: LiveCard;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [nutrition, setNutrition] = useState<Partial<Record<NutritionKey, string>>>({});
  const mutation = useAddLiveItemMutation();

  const term = name.trim();
  const lowerTerm = term.toLowerCase();
  const matches = card.addable.filter((row) =>
    `${row.name.ar ?? ""} ${row.name.en ?? ""} ${row.key}`
      .toLowerCase()
      .includes(lowerTerm)
  );
  const sameName = (row: { name: { ar?: string } }) => row.name.ar?.trim() === term;
  const alreadyInCard = card.items.some(sameName);
  const canCreate = Boolean(term) && !alreadyInCard && !card.addable.some(sameName);

  function add(payload: Omit<AddLiveItemPayload, "sectionKey">) {
    mutation.mutate(
      { sectionKey: card.key, ...payload },
      {
        onSuccess: () => {
          onAdded();
          onClose();
        },
      }
    );
  }

  function createNew() {
    const values = Object.fromEntries(
      Object.entries(nutrition)
        .filter(([, value]) => value.trim() !== "")
        .map(([key, value]) => [key, Number(value)])
    );
    add({
      name: { ar: term },
      ...(Object.keys(values).length ? { nutrition: values } : {}),
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.isPending && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle>إضافة صنف إلى {card.title.ar || card.key}</DialogTitle>
          <DialogDescription className="text-right">
            الصنف يظهر للعملاء في منيو الاشتراكات فور إضافته.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="live-item-name">اسم الصنف</Label>
          <Input
            id="live-item-name"
            autoFocus
            value={name}
            disabled={mutation.isPending}
            placeholder="ابحث عن صنف موجود أو اكتب اسمًا جديدًا"
            onChange={(event) => setName(event.target.value)}
          />
          {alreadyInCard ? (
            <p className="text-sm text-muted-foreground">
              هذا الصنف موجود في الكارت بالفعل؛ افتحه من القائمة.
            </p>
          ) : null}
        </div>

        {matches.length ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">أصناف موجودة</p>
            <ul className="max-h-52 divide-y overflow-y-auto rounded-xl border">
              {matches.map((row) => (
                <li
                  key={row.id}
                  className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  {row.name.ar || row.name.en || row.key}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={mutation.isPending}
                    aria-label={`إضافة ${row.name.ar || row.key}`}
                    onClick={() => add({ optionId: row.id })}
                  >
                    <Plus className="size-4" /> إضافة
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {canCreate ? (
          <div className="space-y-3 rounded-xl border p-3">
            <p className="text-sm font-medium">صنف جديد</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {NUTRITION_FIELDS.map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`live-item-${key}`} className="text-xs">
                    {label}
                  </Label>
                  <Input
                    id={`live-item-${key}`}
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    value={nutrition[key] ?? ""}
                    disabled={mutation.isPending}
                    onChange={(event) =>
                      setNutrition((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
            <Button className="w-full" disabled={mutation.isPending} onClick={createNew}>
              {mutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              إضافة «{term}» كصنف جديد
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
