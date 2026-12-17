import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Flame, Plus, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { CatalogItem, CatalogItemKind } from "@/types/catalogItemTypes";
import { fetchCatalogItems } from "@/utils/fetchCatalogItems";
import { CatalogItemCreateDialog } from "./CatalogItemCreateDialog";
import { CATALOG_ITEMS_QUERY_KEY } from "./catalogItemQueryKeys";

interface Props {
  /** Currently selected catalogItemId ("" when none). */
  value: string;
  onChange: (catalogItemId: string) => void;
  defaultName?: { ar?: string; en?: string };
  defaultKind?: CatalogItemKind;
  /**
   * The link already saved on the server. The backend forbids relinking after the
   * first real assignment, except while it points at an empty auto-created record.
   */
  persistedId?: string;
  /** Shown when nothing is chosen on a new record. */
  emptyHint?: string;
  entityLabel?: string;
}

export function CatalogItemField({
  value,
  onChange,
  defaultName,
  defaultKind = "product",
  persistedId = "",
  emptyHint,
  entityLabel = "المنتج",
}: Props) {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: CATALOG_ITEMS_QUERY_KEY,
    queryFn: () => fetchCatalogItems(),
    staleTime: 30_000,
  });
  const items = useMemo(() => query.data?.data ?? [], [query.data?.data]);
  const selected = items.find((item) => item.id === value) ?? null;
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const rows = needle
      ? items.filter((item) =>
          [item.key, item.nameI18n.ar, item.nameI18n.en, item.itemKind].some(
            (field) => field?.toLowerCase().includes(needle)
          )
        )
      : items;
    return rows.slice(0, 50);
  }, [items, search]);

  const calories = Number(selected?.nutrition?.calories || 0);
  const persisted = items.find((item) => item.id === persistedId) ?? null;
  const persistedIsPlaceholder =
    persisted?.autoCreated === true && persisted.nutritionStatus === "incomplete";
  const locked = Boolean(persistedId) && !persistedIsPlaceholder;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flame className="size-5" />
          سجل التغذية
        </CardTitle>
        <CardDescription>
          يحدد السعرات والقيم الغذائية التي تظهر للعميل. بدون سجل (أو بسعرات 0)
          لا تظهر السعرات في التطبيق.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {selected ? (
          <div className="flex items-start justify-between gap-3 rounded-md border p-3">
            <div className="space-y-1">
              <p className="font-medium">
                {selected.nameI18n.ar || selected.nameI18n.en || selected.key}
              </p>
              <p className="text-xs text-muted-foreground" dir="ltr">
                {selected.key} · {calories} kcal · P {selected.nutrition?.proteinGrams ?? 0} · C{" "}
                {selected.nutrition?.carbsGrams ?? 0} · F {selected.nutrition?.fatGrams ?? 0}
              </p>
              <Badge variant={calories > 0 ? "secondary" : "destructive"}>
                {calories > 0 ? "بيانات مكتملة" : "بيانات ناقصة"}
              </Badge>
              {calories <= 0 ? (
                <p className="text-xs text-muted-foreground">
                  أدخل السعرات من «السعرات والقيم الغذائية» في تبويب القائمة.
                </p>
              ) : null}
            </div>
            {!locked ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="إلغاء الربط"
                onClick={() => onChange("")}
              >
                <X className="size-4" />
              </Button>
            ) : null}
          </div>
        ) : value ? (
          <p className="rounded-md border p-3 text-sm text-muted-foreground">
            مرتبط بسجل غير ظاهر في القائمة الحالية ({value}).
          </p>
        ) : (
          <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            {emptyHint ??
              `لم يُربط ${entityLabel} بسجل تغذية. سيُنشأ سجل فارغ ويُعلَّم «بيانات ناقصة» عند الحفظ، أو اختر سجلًا موجودًا أو أنشئ واحدًا الآن.`}
          </p>
        )}

        {locked ? (
          <p className="text-xs text-muted-foreground">
            الربط ثابت بعد أول تعيين. لتعديل القيم استخدم «السعرات والقيم الغذائية».
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن سجل موجود بالاسم أو المفتاح..."
              />
              <Button type="button" variant="outline" onClick={() => setCreating(true)}>
                <Plus className="size-4" />
                سجل جديد
              </Button>
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-2">
              {query.isLoading ? (
                <p className="p-3 text-center text-sm text-muted-foreground">جارٍ التحميل...</p>
              ) : visible.length === 0 ? (
                <p className="p-3 text-center text-sm text-muted-foreground">لا توجد سجلات مطابقة.</p>
              ) : (
                visible.map((item: CatalogItem) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChange(item.id)}
                    className={`flex w-full items-center justify-between rounded-md border p-2 text-right text-sm transition-colors ${
                      item.id === value ? "border-primary bg-primary/5" : "hover:bg-muted/60"
                    }`}
                  >
                    <span>{item.nameI18n.ar || item.nameI18n.en || item.key}</span>
                    <span className="text-xs text-muted-foreground">
                      {Number(item.nutrition?.calories || 0)} سعرة
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </CardContent>

      <CatalogItemCreateDialog
        open={creating}
        onOpenChange={setCreating}
        defaultName={defaultName}
        defaultKind={defaultKind}
        onSelected={(item) => onChange(item.id)}
      />
    </Card>
  );
}
