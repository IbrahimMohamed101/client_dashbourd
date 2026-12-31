import { useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  useMealPlannerLiveItemsQuery,
  useSetLiveItemOpenMutation,
} from "@/hooks/menu/useMealPlannerLiveItems";
import type { LiveCard, LiveItem } from "@/utils/fetchMealPlannerLiveItems";
import { MealPlannerAddLiveItemDialog } from "./MealPlannerAddLiveItemDialog";
import { mealPlannerErrorMessage } from "./mealPlannerV2Utils";

const CLOSED_REASON_COPY: Record<string, string> = {
  UNAVAILABLE: "غير متوفر في المنيو كله",
  HIDDEN: "مخفي من المنيو كله",
  INACTIVE: "معطّل من المنيو كله",
  CATALOG_ITEM_UNAVAILABLE: "مقفول من الكتالوج",
  UNPUBLISHED: "لم يُنشر بعد",
  CLOSED_IN_PRODUCT: "مقفول داخل الوجبة",
};

export function MealPlannerLiveItemsPanel({
  canWrite,
  onItemAdded,
}: {
  canWrite: boolean;
  onItemAdded: () => void;
}) {
  const [search, setSearch] = useState("");
  const [addTarget, setAddTarget] = useState<LiveCard | null>(null);
  const query = useMealPlannerLiveItemsQuery();
  const toggle = useSetLiveItemOpenMutation();

  const term = search.trim().toLowerCase();
  const cards = (query.data?.cards ?? [])
    .map((card) => ({
      ...card,
      items: card.items.filter((item) =>
        `${item.name.ar} ${item.name.en} ${item.key}`.toLowerCase().includes(term)
      ),
    }))
    .filter((card) => !term || card.items.length);

  return (
    <section
      className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5"
      aria-labelledby="live-items-title"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="live-items-title" className="font-semibold">
            فتح وقفل الأصناف
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            التغيير هنا يظهر للعملاء فورًا في منيو الاشتراكات بدون نشر.
          </p>
        </div>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث عن صنف..."
            aria-label="ابحث عن صنف"
            className="pr-9"
          />
        </div>
      </div>

      {query.isLoading ? (
        <div className="grid min-h-24 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : query.error ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
          {mealPlannerErrorMessage(query.error, "تعذر تحميل أصناف المنيو")}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            إعادة المحاولة
          </Button>
        </div>
      ) : !cards.length ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {term ? "لا يوجد صنف بهذا الاسم في المنيو المنشور." : "لا يوجد منيو منشور بعد."}
        </p>
      ) : (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {cards.map((card) => (
            <div key={card.key} className="overflow-hidden rounded-xl border">
              <div className="flex min-h-12 items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2">
                <h3 className="text-sm font-medium">
                  {card.title.ar || card.title.en || card.key}
                </h3>
                {canWrite && card.canAdd ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`إضافة صنف إلى ${card.title.ar || card.key}`}
                    onClick={() =>
                      setAddTarget(
                        query.data?.cards.find((row) => row.key === card.key) ?? card
                      )
                    }
                  >
                    <Plus className="size-4" /> إضافة صنف
                  </Button>
                ) : null}
              </div>
              <ul className="divide-y">
                {card.items.map((item) => (
                  <LiveItemRow
                    key={item.id}
                    item={item}
                    disabled={!canWrite || toggle.isPending}
                    saving={toggle.isPending && toggle.variables.id === item.id}
                    onToggle={(isOpen) =>
                      toggle.mutate({ type: item.type, id: item.id, isOpen })
                    }
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {addTarget ? (
        <MealPlannerAddLiveItemDialog
          card={addTarget}
          onClose={() => setAddTarget(null)}
          onAdded={onItemAdded}
        />
      ) : null}
    </section>
  );
}

function LiveItemRow({
  item,
  disabled,
  saving,
  onToggle,
}: {
  item: LiveItem;
  disabled: boolean;
  saving: boolean;
  onToggle: (isOpen: boolean) => void;
}) {
  const name = item.name.ar || item.name.en || item.key;
  const reasons = item.closedReasons
    .map((reason) => CLOSED_REASON_COPY[reason])
    .filter(Boolean);
  return (
    <li className="flex min-h-12 items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className={`text-sm ${item.isOpen ? "" : "text-muted-foreground"}`}>
          {name}
        </p>
        {reasons.length ? (
          <p className="text-xs text-muted-foreground">{reasons.join(" • ")}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {saving ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : (
          <Badge variant={item.isOpen ? "outline" : "secondary"}>
            {item.isOpen ? "مفتوح" : "مقفول"}
          </Badge>
        )}
        <Switch
          checked={item.isOpen}
          disabled={disabled}
          aria-label={`${item.isOpen ? "قفل" : "فتح"} ${name}`}
          onCheckedChange={onToggle}
        />
      </div>
    </li>
  );
}
