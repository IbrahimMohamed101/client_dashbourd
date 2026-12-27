import { resolveOperationsLocalizedText } from "@/lib/operationsKitchenV2Presentation";
import type { KitchenAddonGroup, OperationAddonPlan, UnifiedQueueItem } from "@/types/dashboardOpsTypes";

/** One portion of a snack, juice... subscription with no product recorded for the day. */
export interface PendingSlipAddon {
  key: string;
  label: string;
  products: string[];
}

/** Product named for paper, by pending add-on key. Never saved. */
export type DeliverySlipAddonChoices = Record<string, string>;

const count = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

const labelOf = (value: Pick<KitchenAddonGroup, "label" | "labelI18n">) =>
  resolveOperationsLocalizedText({ labelI18n: value.labelI18n, label: value.label }, "").trim();

function belongsTo(group: KitchenAddonGroup, plan: OperationAddonPlan): boolean {
  if (group.balanceBucketId && plan.balanceBucketId) {
    if (group.balanceBucketId === plan.balanceBucketId) return true;
  }
  if (group.addonPlanId && plan.addonPlanId) return group.addonPlanId === plan.addonPlanId;
  return Boolean(labelOf(plan)) && labelOf(group) === labelOf(plan);
}

/**
 * Compared with the listed products rather than with selectedTodayQty: the
 * server counts old automatic reservations there but leaves them out of the
 * list, so the subscription would silently be missing from the paper.
 */
export function getPendingSlipAddons(item: UnifiedQueueItem): PendingSlipAddon[] {
  const groups = (item.kitchen?.addonGroups ?? []).map((group) => ({
    group,
    left: (group.items ?? []).reduce((sum, addon) => sum + Math.max(1, count(addon.quantity)), 0),
  }));

  return (item.addonPlans ?? []).flatMap((plan, index) => {
    const label = labelOf(plan);
    if (!label) return [];
    const perDay = Math.max(1, count(plan.quantityPerDay));
    let listed = 0;
    for (const entry of groups) {
      if (listed >= perDay || !belongsTo(entry.group, plan)) continue;
      const used = Math.min(entry.left, perDay - listed);
      entry.left -= used;
      listed += used;
    }
    let pending = perDay - listed;
    // Nothing is due once the balance is used up, except what is already reserved.
    if (plan.remainingQty != null) {
      const reserved = Math.max(0, count(plan.selectedTodayQty) - listed);
      pending = Math.min(pending, count(plan.remainingQty) + reserved);
    }
    const products = [...new Set(
      (plan.products ?? [])
        .map((product) => resolveOperationsLocalizedText(product, "").trim())
        .filter(Boolean)
    )];
    const planKey = plan.balanceBucketId || plan.entitlementKey || plan.addonPlanId || String(index);
    return Array.from({ length: pending }, (_, unit) => ({ key: `${planKey}:${index}:${unit}`, label, products }));
  });
}
