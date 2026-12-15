export type AddonPurchasePaymentMethod = "cash" | "visa";

export interface AddonPurchaseI18nName {
  ar: string;
  en: string;
}

export interface AddonPurchaseQuote {
  days: number;
  quantityPerDay: number;
  unitPriceHalala: number;
  totalHalala: number;
  totalSar: number;
  units: number;
  balanceAfter: number;
  capacity: number;
  allowed: boolean;
  reason: string | null;
  reasonAr: string | null;
}

export interface AddonPurchaseDuration {
  days: number;
  unitPriceHalala: number;
  quotes: AddonPurchaseQuote[];
}

export interface AddonPurchaseBalance {
  bucketId: string;
  purchasedQty: number;
  remainingQty: number;
  reservedQty: number;
  consumedQty: number;
}

export interface AddonPurchasePlanOption {
  addonPlanId: string;
  name: AddonPurchaseI18nName;
  description: AddonPurchaseI18nName;
  imageUrl: string;
  category: string;
  allowanceCategory: string;
  maxPerDay: number;
  owned: boolean;
  quantityPerDayLocked: boolean;
  quantityPerDay: number;
  quantityChoices: number[];
  balance: AddonPurchaseBalance | null;
  blockedReason: string | null;
  blockedReasonAr: string | null;
  durations: AddonPurchaseDuration[];
}

export interface AddonPurchaseHistoryRow {
  paymentId: string;
  status: string;
  applied: boolean;
  amountHalala: number;
  amountSar: number;
  method: string;
  addonPlanId: string;
  addonPlanName: AddonPurchaseI18nName | null;
  category: string;
  days: number;
  quantityPerDay: number;
  units: number;
  collectedBy: string | null;
  paidAt: string | null;
}

export interface AddonPurchaseOptions {
  subscriptionId: string;
  status: string;
  businessDate: string;
  validityEndDate: string | null;
  daysLeft: number;
  canPurchase: boolean;
  blockedReason: string | null;
  blockedReasonAr: string | null;
  currency: string;
  addonPlans: AddonPurchasePlanOption[];
  paymentMethodOptions: {
    method: AddonPurchasePaymentMethod;
    key: string;
    label: string;
    labelAr: string;
  }[];
  purchases: AddonPurchaseHistoryRow[];
}

export interface AddonPurchaseOptionsResponse {
  status: boolean;
  data: AddonPurchaseOptions;
}

export interface AddonPurchasePayload {
  addonPlanId: string;
  days: number;
  quantityPerDay: number;
  payment: {
    method: AddonPurchasePaymentMethod;
    collectedAmountHalala: number;
  };
}

export interface AddonPurchaseResult {
  idempotent: boolean;
  subscriptionId: string;
  addonPlanId: string;
  days: number;
  quantityPerDay: number;
  unitsAdded: number;
  amountHalala: number;
  balance: AddonPurchaseBalance | null;
  payment: AddonPurchaseHistoryRow;
}

export interface AddonPurchaseResponse {
  status: boolean;
  data: AddonPurchaseResult;
}
