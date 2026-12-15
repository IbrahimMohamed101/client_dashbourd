import api from "@/lib/apis";
import type {
  AddonPurchaseOptionsResponse,
  AddonPurchasePayload,
  AddonPurchaseResponse,
} from "@/types/subscriptionAddonPurchaseTypes";

export const subscriptionAddonPurchaseOptionsUrl = (subscriptionId: string) =>
  `/api/dashboard/subscriptions/${encodeURIComponent(subscriptionId)}/addon-purchases/options`;

export const subscriptionAddonPurchasesUrl = (subscriptionId: string) =>
  `/api/dashboard/subscriptions/${encodeURIComponent(subscriptionId)}/addon-purchases`;

export const fetchSubscriptionAddonPurchaseOptions = async (
  subscriptionId: string
): Promise<AddonPurchaseOptionsResponse> => {
  const response = await api.get(subscriptionAddonPurchaseOptionsUrl(subscriptionId));
  return response.data;
};

export const purchaseSubscriptionAddon = async ({
  subscriptionId,
  payload,
  idempotencyKey,
}: {
  subscriptionId: string;
  payload: AddonPurchasePayload;
  idempotencyKey: string;
}): Promise<AddonPurchaseResponse> => {
  const response = await api.post(subscriptionAddonPurchasesUrl(subscriptionId), payload, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return response.data;
};
