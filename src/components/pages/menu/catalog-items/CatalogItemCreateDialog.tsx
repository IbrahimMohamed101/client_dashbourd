import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Link2, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CATALOG_ITEM_KINDS,
  CATALOG_ITEM_KIND_LABELS,
  type CatalogItem,
  type CatalogItemDuplicate,
  type CatalogItemKind,
  type CatalogNutrition,
} from "@/types/catalogItemTypes";
import {
  CatalogItemDuplicateError,
  createCatalogItem,
} from "@/utils/fetchCatalogItems";
import { CATALOG_ITEMS_QUERY_KEY } from "./catalogItemQueryKeys";

const emptyNutrition = (): CatalogNutrition => ({
  calories: 0,
  proteinGrams: 0,
  carbsGrams: 0,
  fatGrams: 0,
});

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName?: { ar?: string; en?: string };
  defaultKind?: CatalogItemKind;
  /** Called with the newly created record, or with an existing one the user chose instead of a duplicate. */
  onSelected: (item: CatalogItem) => void;
}

export function CatalogItemCreateDialog({
  open,
  onOpenChange,
  defaultName,
  defaultKind = "product",
  onSelected,
}: Props) {
  const queryClient = useQueryClient();
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [key, setKey] = useState("");
  const [kind, setKind] = useState<CatalogItemKind>(defaultKind);
  const [nutrition, setNutrition] = useState<CatalogNutrition>(emptyNutrition);
  const [duplicates, setDuplicates] = useState<CatalogItemDuplicate[]>([]);

  useEffect(() => {
    if (!open) return;
    setNameAr(defaultName?.ar ?? "");
    setNameEn(defaultName?.en ?? "");
    setKey("");
    setKind(defaultKind);
    setNutrition(emptyNutrition());
    setDuplicates([]);
    // Only reset when the dialog is (re)opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const create = useMutation({
    mutationFn: (allowDuplicate: boolean) =>
      createCatalogItem({
        key: key.trim() || undefined,
        nameI18n: { ar: nameAr.trim(), en: nameEn.trim() },
        itemKind: kind,
        nutrition,
        allowDuplicate: allowDuplicate || undefined,
      }),
    onSuccess: async (item) => {
      await queryClient.invalidateQueries({ queryKey: CATALOG_ITEMS_QUERY_KEY });
      toast.success("تم إنشاء سجل التغذية");
      onSelected(item);
      onOpenChange(false);
    },
    onError: (error) => {
      if (error instanceof CatalogItemDuplicateError) {
        setDuplicates(error.duplicates);
        return;
      }
      toast.error("تعذر إنشاء سجل التغذية");
    },
  });

  const canSubmit = Boolean(nameAr.trim() || nameEn.trim());
  const keyConflict = duplicates.some((item) => item.matchedBy.includes("key"));
  const setValue = (field: keyof CatalogNutrition, value: string) =>
    setNutrition((current) => ({
      ...current,
      [field]: Math.max(0, Number(value) || 0),
    }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" dir="rtl">
        <DialogHeader className="text-right">
          <DialogTitle>إنشاء سجل تغذية جديد</DialogTitle>
          <DialogDescription>
            السجل هو مصدر السعرات والقيم الغذائية التي تظهر للعميل في التطبيق.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>الاسم بالعربية</Label>
              <Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>الاسم بالإنجليزية</Label>
              <Input
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>المفتاح (اختياري)</Label>
              <Input
                dir="ltr"
                placeholder="يُولَّد تلقائيًا من الاسم"
                value={key}
                onChange={(e) => setKey(e.target.value.toLowerCase())}
              />
            </div>
            <div className="space-y-2">
              <Label>نوع الصنف</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as CatalogItemKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATALOG_ITEM_KINDS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {CATALOG_ITEM_KIND_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["calories", "السعرات الحرارية"],
                ["proteinGrams", "البروتين (جم)"],
                ["carbsGrams", "الكربوهيدرات (جم)"],
                ["fatGrams", "الدهون (جم)"],
              ] as const
            ).map(([field, label]) => (
              <div key={field} className="space-y-2">
                <Label>{label}</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.1"
                  value={nutrition[field]}
                  onChange={(e) => setValue(field, e.target.value)}
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            القيمة 0 للسعرات لن تُعرض في التطبيق، ويُعتبر السجل «بيانات ناقصة».
          </p>

          {duplicates.length > 0 ? (
            <div
              role="alert"
              className="space-y-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-3"
            >
              <p className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className="size-4 text-amber-600" />
                يوجد سجل بنفس الاسم أو المفتاح. اربط بالسجل الموجود بدل إنشاء نسخة
                ثانية.
              </p>
              <ul className="space-y-2">
                {duplicates.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-md border bg-background p-2"
                  >
                    <span className="text-sm">
                      <span className="block font-medium">
                        {item.nameI18n.ar || item.nameI18n.en || item.key}
                      </span>
                      <span className="block text-xs text-muted-foreground" dir="ltr">
                        {item.key} · {Number(item.nutrition?.calories || 0)} kcal ·{" "}
                        {item.usageCount} مرتبط
                      </span>
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onSelected(item);
                        onOpenChange(false);
                      }}
                    >
                      <Link2 className="size-4" />
                      ربط بهذا السجل
                    </Button>
                  </li>
                ))}
              </ul>
              {keyConflict ? (
                <p className="text-xs text-muted-foreground">
                  المفتاح مستخدم بالفعل، غيّره لإنشاء سجل جديد.
                </p>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={create.isPending}
                  onClick={() => create.mutate(true)}
                >
                  إنشاء سجل جديد رغم ذلك
                </Button>
              )}
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-row-reverse gap-2 sm:justify-start">
          <Button
            type="button"
            disabled={!canSubmit || create.isPending}
            onClick={() => {
              setDuplicates([]);
              create.mutate(false);
            }}
          >
            <Plus className="size-4" />
            {create.isPending ? "جارٍ الإنشاء..." : "إنشاء السجل"}
          </Button>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
