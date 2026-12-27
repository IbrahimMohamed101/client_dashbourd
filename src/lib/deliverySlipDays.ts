import { queryOptions } from "@tanstack/react-query";
import { getAllDeliveryOperationItems } from "@/lib/deliveryOperations";
import type { DeliverySlipMealChoices } from "@/lib/deliverySlipMealChoices";
import { isOneTimeOrder, type UnifiedQueueItem } from "@/types/dashboardOpsTypes";
import { fetchDashboardOpsList } from "@/utils/fetchDashboardOpsData";

/** The subscription behind a delivery day; null when it has no other days. */
export function getDeliverySubscriptionId(item: UnifiedQueueItem): string | null {
  if (isOneTimeOrder(item)) return null;
  const id = (item.rawData as { subscriptionId?: unknown } | null | undefined)?.subscriptionId;
  return id ? String(id) : null;
}

export function findSubscriptionDelivery(
  items: UnifiedQueueItem[],
  subscriptionId: string
): UnifiedQueueItem | null {
  return items.find((item) => getDeliverySubscriptionId(item) === subscriptionId) ?? null;
}

/** Every delivery of a past or future day: the same read the board does. */
export const deliverySlipDayQueryOptions = (date: string) =>
  queryOptions({
    queryKey: ["delivery-slip", "day", date],
    queryFn: async () => {
      const response = await fetchDashboardOpsList(date);
      return getAllDeliveryOperationItems(response.data?.items ?? []);
    },
    staleTime: 30_000,
    retry: 1,
  });

/**
 * Meals named for paper, by delivery day. Held in memory until the page is
 * reloaded, so changing the board date or reprinting does not lose them.
 */
const rememberedChoices = new Map<string, DeliverySlipMealChoices>();

export const recallMealChoices = (item: UnifiedQueueItem): DeliverySlipMealChoices =>
  rememberedChoices.get(item.id) ?? {};

export const rememberMealChoices = (item: UnifiedQueueItem, choices: DeliverySlipMealChoices) => {
  rememberedChoices.set(item.id, choices);
};
