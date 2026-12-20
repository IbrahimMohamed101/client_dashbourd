import type { Addon } from "@/types/addonTypes";

export interface AddonDurationOption {
  days: number;
  priceSar: number;
  isPlanLength: boolean;
}

interface PackageLike {
  id?: string;
  _id?: string;
  daysCount?: number;
}

// Mirrors the backend rule (addonDurationPricing): a length is offered when the
// add-on has a price-matrix row on a base plan of that length, the price is
// unambiguous, and the length is not longer than the selected package.
export function resolveAddonDurationOptions(
  addon: Addon,
  selectedPlanId: string,
  packages: PackageLike[]
): AddonDurationOption[] {
  const daysByPlanId = new Map<string, number>();
  for (const pkg of packages) {
    const id = pkg.id || pkg._id;
    if (id && Number(pkg.daysCount) > 0) daysByPlanId.set(id, Number(pkg.daysCount));
  }
  const planDays = daysByPlanId.get(selectedPlanId) || 0;
  if (!planDays) return [];

  const pricesByDays = new Map<number, Set<number>>();
  let ownPriceSar: number | null = null;
  for (const price of addon.planPrices || []) {
    if (price.isActive === false) continue;
    const days = Number(price.daysCount) || daysByPlanId.get(price.basePlanId) || 0;
    const priceSar = Number(price.priceSar ?? Number(price.priceHalala) / 100);
    if (!days || !Number.isFinite(priceSar)) continue;
    if (price.basePlanId === selectedPlanId) ownPriceSar = priceSar;
    if (!pricesByDays.has(days)) pricesByDays.set(days, new Set());
    pricesByDays.get(days)!.add(priceSar);
  }

  const options: AddonDurationOption[] = [];
  for (const [days, prices] of pricesByDays.entries()) {
    if (days > planDays) continue;
    if (days === planDays) {
      const priceSar = ownPriceSar ?? (prices.size === 1 ? [...prices][0] : null);
      if (priceSar !== null) options.push({ days, priceSar, isPlanLength: true });
      continue;
    }
    if (prices.size !== 1) continue;
    options.push({ days, priceSar: [...prices][0], isPlanLength: false });
  }
  return options.sort((a, b) => a.days - b.days);
}

// The duration actually sent: undefined means "same as the package".
export function effectiveAddonDuration(
  durationDays: number | undefined,
  options: AddonDurationOption[]
): AddonDurationOption | undefined {
  if (durationDays) {
    const match = options.find((option) => option.days === durationDays);
    if (match) return match;
  }
  return options.find((option) => option.isPlanLength);
}
