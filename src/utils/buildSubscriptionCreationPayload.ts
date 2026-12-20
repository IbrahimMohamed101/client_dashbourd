import type { CreateSubscriptionSchemaType } from "@/lib/validations/createSubscriptionSchema";

export interface SubscriptionCreationPayload extends Record<string, unknown> {
  userId: string;
  subscriptionMode: "standalone" | "stack_into_current";
  planId: string;
  grams: number;
  mealsPerDay: number;
  startDate: string;
  promoCode?: string;
  premiumItems: Array<{
    premiumKey: string;
    qty: number;
  }>;
  addons: Array<{
    addonPlanId: string;
    quantityPerDay: number;
    durationDays?: number;
  }>;
  delivery:
    | {
        type: "delivery";
        zoneId: string;
        address: Record<string, unknown>;
        window?: string;
        slot: {
          type: string;
          window: string;
          slotId: string;
        };
      }
    | {
        type: "pickup";
        pickupLocationId: string;
        slot: {
          type: string;
          window: string;
          slotId: string;
        };
      };
  payment: {
    method: "cash" | "visa";
  };
}

export type SubscriptionQuotePayload = Omit<
  SubscriptionCreationPayload,
  "payment"
>;

export function normalizePromoCode(value: unknown) {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  return normalized || undefined;
}

export function buildSubscriptionCreationPayload(
  data: CreateSubscriptionSchemaType
): SubscriptionCreationPayload {
  const slot = {
    type: data.delivery.slot.type,
    window: data.delivery.slot.window.trim(),
    slotId: data.delivery.slot.slotId,
  };

  const delivery: SubscriptionCreationPayload["delivery"] =
    data.delivery.type === "delivery"
      ? {
          type: "delivery",
          zoneId: data.delivery.zoneId,
          address: data.delivery.address,
          ...(slot.window ? { window: slot.window } : {}),
          slot,
        }
      : {
          type: "pickup",
          pickupLocationId: data.delivery.pickupLocationId || "",
          slot,
        };

  const promoCode = normalizePromoCode(data.promoCode);

  return {
    userId: data.userId,
    subscriptionMode: data.subscriptionMode,
    planId: data.planId,
    grams: data.grams,
    mealsPerDay: data.mealsPerDay,
    startDate: data.startDate,
    ...(promoCode ? { promoCode } : {}),
    premiumItems: data.premiumItems.map((item) => ({
      premiumKey: item.premiumKey.trim(),
      qty: item.qty,
    })),
    addons: data.addons.map((addon) => ({
      addonPlanId: addon.addonPlanId.trim(),
      quantityPerDay: addon.quantityPerDay,
      ...(addon.durationDays ? { durationDays: addon.durationDays } : {}),
    })),
    delivery,
    payment: {
      method: data.paymentMethod,
    },
  };
}

export function buildSubscriptionQuotePayload(
  data: CreateSubscriptionSchemaType
): SubscriptionQuotePayload {
  const payload = buildSubscriptionCreationPayload(data);
  const { payment, ...quotePayload } = payload;
  void payment; // Quotes deliberately exclude payment instructions.
  return quotePayload;
}
