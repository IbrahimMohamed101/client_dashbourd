import { useCallback, useEffect, useMemo } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAddonsQuery } from "@/hooks/useAddonsQuery";
import { useSubscriptionPackagesQuery } from "@/hooks/usePackagesQuery";
import {
  effectiveAddonDuration,
  resolveAddonDurationOptions,
  type AddonDurationOption,
} from "@/utils/addonDurationOptions";
import { ShoppingBag, Check } from "lucide-react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import type { CreateSubscriptionSchemaType } from "@/lib/validations/createSubscriptionSchema";
import type { Addon } from "@/types/addonTypes";

interface AddonsSectionProps {
  form: UseFormReturn<CreateSubscriptionSchemaType>;
  onPriceChange?: (price: { halala: number; currency?: string }) => void;
}

export function AddonsSection({ form, onPriceChange }: AddonsSectionProps) {
  const { data: addonsResponse, isLoading } = useAddonsQuery();
  const allAddons = addonsResponse?.data?.filter((a) => a.isActive) || [];
  const selectedPlanId = form.watch("planId");
  const { data: packagesResponse } = useSubscriptionPackagesQuery();
  const packages = useMemo(() => packagesResponse?.data || [], [packagesResponse]);

  const getSubscriptionAddons = () => allAddons;
  const getOneTimeAddons = () => [];

  const { fields, append, remove, update } = useFieldArray({
    control: form.control,
    name: "addons",
  });

  const selectedAddons = form.watch("addons") || [];

  const getSelectedSet = () =>
    new Set(fields.map((field) => field.addonPlanId));

  const toggleAddon = useCallback(
    (addonPlanId: string) => {
      const idx = fields.findIndex(
        (field) => field.addonPlanId === addonPlanId
      );
      if (idx >= 0) {
        remove(idx);
      } else {
        append({ addonPlanId, quantityPerDay: 1 });
      }
    },
    [fields, remove, append]
  );

  const addonsTotalSar = selectedAddons.reduce((total, selected) => {
    const addon = allAddons.find(
      (item) => getAddonPlanId(item) === selected.addonPlanId
    );
    if (!addon) return total;

    const quantity = Math.max(0, Number(selected.quantityPerDay) || 0);
    const duration = effectiveAddonDuration(
      selected.durationDays,
      resolveAddonDurationOptions(addon, selectedPlanId, packages)
    );
    const unitSar = duration ? duration.priceSar : resolveAddonPriceSar(addon, selectedPlanId);
    return total + unitSar * quantity;
  }, 0);

  // A package change can make a chosen add-on length invalid (longer than the
  // new package, or not priced): fall back to the package length.
  useEffect(() => {
    fields.forEach((field, index) => {
      if (!field.durationDays) return;
      const addon = allAddons.find((item) => getAddonPlanId(item) === field.addonPlanId);
      const options = addon ? resolveAddonDurationOptions(addon, selectedPlanId, packages) : [];
      if (!options.some((option) => option.days === field.durationDays && !option.isPlanLength)) {
        update(index, { ...field, durationDays: undefined });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPlanId, packages]);

  const setAddonDuration = useCallback(
    (addonPlanId: string, option: AddonDurationOption) => {
      const index = fields.findIndex((field) => field.addonPlanId === addonPlanId);
      if (index < 0) return;
      update(index, {
        ...fields[index],
        durationDays: option.isPlanLength ? undefined : option.days,
      });
    },
    [fields, update]
  );

  useEffect(() => {
    onPriceChange?.({
      halala: Math.round(addonsTotalSar * 100),
      currency: "SAR",
    });
  }, [addonsTotalSar, onPriceChange]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
            <ShoppingBag className="size-4" />
          </div>
          الإضافات
        </CardTitle>
        <CardDescription>
          اختر الإضافات المرغوبة للاشتراك (اختياري)
          {fields.length > 0 && (
            <span className="mr-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
              {fields.length} مختار
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : (
          <>
            {getSubscriptionAddons().length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-foreground">
                    إضافات الاشتراك
                  </h4>
                  <span className="text-xs text-muted-foreground">
                    (تضاف يومياً)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {getSubscriptionAddons().map((addon: Addon) => {
                    const id = getAddonPlanId(addon);
                    const isSelected = getSelectedSet().has(id);
                    const options = resolveAddonDurationOptions(addon, selectedPlanId, packages);
                    const selection = selectedAddons.find((item) => item.addonPlanId === id);
                    const current = effectiveAddonDuration(selection?.durationDays, options);

                    return (
                      <div key={id} className="space-y-2">
                        <AddonCard
                          addon={addon}
                          selectedPlanId={selectedPlanId}
                          isSelected={isSelected}
                          priceSarOverride={current?.priceSar}
                          onToggle={toggleAddon}
                        />
                        {isSelected && options.length > 1 ? (
                          <AddonDurationPicker
                            options={options}
                            value={current?.days}
                            onChange={(option) => setAddonDuration(id, option)}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {getOneTimeAddons().length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-foreground">
                    إضافات لمرة واحدة
                  </h4>
                  <span className="text-xs text-muted-foreground">
                    (تضاف مرة واحدة)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {getOneTimeAddons().map((addon: Addon) => (
                    <AddonCard
                      key={addon._id}
                      addon={addon}
                      selectedPlanId={selectedPlanId}
                      isSelected={getSelectedSet().has(addon._id)}
                      onToggle={toggleAddon}
                    />
                  ))}
                </div>
              </div>
            )}

            {getSubscriptionAddons().length === 0 && (
              <div className="rounded-lg border border-dashed border-border/60 py-8 text-center">
                <ShoppingBag className="mx-auto mb-2 size-8 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">
                  لا توجد إضافات متاحة
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function getAddonPlanId(addon: Addon) {
  return addon.id || addon._id;
}

function resolveAddonPriceSar(addon: Addon, selectedPlanId: string) {
  const matchingPrice = addon.planPrices?.find(
    (price) => price.basePlanId === selectedPlanId
  );
  return Number(
    matchingPrice?.priceSar ??
      addon.planPrices?.[0]?.priceSar ??
      addon.priceSar ??
      addon.price ??
      0
  );
}

function AddonDurationPicker({
  options,
  value,
  onChange,
}: {
  options: AddonDurationOption[];
  value?: number;
  onChange: (option: AddonDurationOption) => void;
}) {
  return (
    <div className="rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">
        مدة الإضافة
      </p>
      <div role="radiogroup" aria-label="مدة الإضافة" className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const checked = option.days === value;
          return (
            <button
              key={option.days}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(option)}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                checked
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-muted"
              }`}
            >
              {option.days} يوم · {option.priceSar} ريال
              {option.isPlanLength ? " (مدة الباقة)" : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AddonCard({
  addon,
  selectedPlanId,
  isSelected,
  priceSarOverride,
  onToggle,
}: {
  addon: Addon;
  selectedPlanId: string;
  isSelected: boolean;
  priceSarOverride?: number;
  onToggle: (id: string) => void;
}) {
  const planId = getAddonPlanId(addon);
  const priceSar = priceSarOverride ?? resolveAddonPriceSar(addon, selectedPlanId);
  const description = addon.description?.ar || addon.category;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onToggle(planId)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(planId);
        }
      }}
      className={`group relative flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-right transition-all ${
        isSelected
          ? "border-primary/40 bg-primary/5 shadow-sm ring-1 ring-primary/20"
          : "border-border/50 hover:border-border hover:bg-muted/30"
      }`}
    >
      <div className="pt-0.5">
        <div
          className={`flex size-4 shrink-0 items-center justify-center rounded-[4px] border shadow-xs transition-colors ${
            isSelected
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-transparent"
          }`}
        >
          {isSelected && <Check className="size-3" />}
        </div>
      </div>
      {addon.imageUrl?.trim() ? (
        <img
          src={addon.imageUrl}
          alt={addon.name.ar}
          className="size-12 shrink-0 rounded-lg object-cover"
        />
      ) : null}
      <div className="flex-1">
        <p className="text-sm font-semibold">{addon.name.ar}</p>
        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="shrink-0 text-left">
        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-600">
          {priceSar} ريال
        </span>
      </div>
    </div>
  );
}
