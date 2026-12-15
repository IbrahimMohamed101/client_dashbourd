import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  fetchSubscriptionAddonPurchaseOptions,
  purchaseSubscriptionAddon,
} from "@/utils/fetchSubscriptionAddonPurchases";

export const subscriptionAddonPurchaseOptionsQueryOptions = (subscriptionId: string) =>
  queryOptions({
    queryKey: ["subscription-addon-purchase-options", subscriptionId],
    queryFn: () => fetchSubscriptionAddonPurchaseOptions(subscriptionId),
    enabled: Boolean(subscriptionId),
    staleTime: 1000 * 30,
  });

export const useSubscriptionAddonPurchaseOptionsQuery = (
  subscriptionId: string,
  { enabled = true }: { enabled?: boolean } = {}
) =>
  useQuery({
    ...subscriptionAddonPurchaseOptionsQueryOptions(subscriptionId),
    enabled: Boolean(subscriptionId) && enabled,
  });

export const usePurchaseSubscriptionAddonMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: purchaseSubscriptionAddon,
    onSuccess: (_data, { subscriptionId }) => {
      queryClient.invalidateQueries({ queryKey: ["subscription-addon-purchase-options", subscriptionId] });
      queryClient.invalidateQueries({ queryKey: ["subscription-addon-entitlements", subscriptionId] });
      queryClient.invalidateQueries({ queryKey: ["subscription-details", subscriptionId] });
      queryClient.invalidateQueries({ queryKey: ["subscription-audit", subscriptionId] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
    },
  });
};
