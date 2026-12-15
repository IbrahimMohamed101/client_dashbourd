import { parseApiError } from "@/lib/apiErrors";
import type {
  AddonPurchaseDuration,
  AddonPurchasePlanOption,
  AddonPurchaseQuote,
} from "@/types/subscriptionAddonPurchaseTypes";

export const ADDON_PURCHASE_ROLES = ["superadmin", "admin", "cashier", "restaurant"] as const;

const ERROR_MESSAGES_AR: Record<string, string> = {
  SUBSCRIPTION_NOT_ACTIVE: "يجب أن يكون الاشتراك نشطًا لإضافة اشتراك إضافة.",
  SUBSCRIPTION_VALIDITY_ENDED: "انتهت صلاحية الاشتراك، لا يمكن إضافة اشتراك إضافة.",
  STACKED_SUBSCRIPTION_NOT_SUPPORTED: "الاشتراكات المجمعة غير مدعومة في إضافة الاشتراكات حاليًا.",
  EXCEEDS_REMAINING_DAYS: "الرصيد بعد الإضافة أكبر مما يمكن استهلاكه قبل نهاية الاشتراك.",
  CATEGORY_ALREADY_OWNED: "لدى العميل اشتراك آخر من نفس النوع.",
  BALANCE_BUCKET_UNRESOLVED: "رصيد هذه الإضافة يحتاج مراجعة قبل الشراء.",
  ADDON_BALANCE_UNRESOLVED: "رصيد هذه الإضافة يحتاج مراجعة قبل الشراء.",
  PAYMENT_AMOUNT_MISMATCH: "المبلغ تغيّر على الخادم. حدّث الصفحة وراجع السعر ثم أعد المحاولة.",
  DURATION_NOT_AVAILABLE: "هذه المدة لم تعد متاحة لهذه الإضافة.",
  QUANTITY_PER_DAY_LOCKED: "الكمية اليومية يجب أن تطابق اشتراك العميل الحالي في هذه الإضافة.",
  INVALID_QUANTITY: "الكمية اليومية غير متاحة لهذه الإضافة.",
  ADDON_PLAN_NOT_FOUND: "هذه الإضافة لم تعد متاحة.",
  IDEMPOTENCY_KEY_REUSED: "تم تعديل الطلب بعد إرساله. أغلق النافذة وأعد المحاولة.",
  ADDON_PURCHASE_CONFLICT: "تغيّر الاشتراك أثناء التنفيذ. أعد المحاولة.",
  FORBIDDEN: "ليست لديك صلاحية لإضافة اشتراك إضافة.",
};

export function addonPurchaseErrorMessage(error: unknown): string {
  const parsed = parseApiError(error);
  if (parsed.code && ERROR_MESSAGES_AR[parsed.code]) return ERROR_MESSAGES_AR[parsed.code];
  if (parsed.status === 403) return ERROR_MESSAGES_AR.FORBIDDEN;
  if (!parsed.status) return "تعذر الاتصال بالخادم. تحقق من الاتصال ثم أعد المحاولة بنفس الطلب.";
  return parsed.message || "تعذر إتمام عملية الشراء.";
}

export function formatSar(halala: number): string {
  const value = (Number(halala) || 0) / 100;
  return `${value.toLocaleString("ar-SA-u-nu-latn", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ر.س`;
}

export function addonPlanName(plan: { name: { ar: string; en: string } } | null | undefined): string {
  if (!plan) return "";
  return plan.name.ar || plan.name.en;
}

export function findQuote(
  duration: AddonPurchaseDuration | undefined,
  quantityPerDay: number
): AddonPurchaseQuote | undefined {
  return duration?.quotes.find((quote) => quote.quantityPerDay === quantityPerDay);
}

/** First duration the customer can actually buy, so the dialog opens on a valid choice. */
export function defaultDurationDays(plan: AddonPurchasePlanOption, quantityPerDay: number): number | null {
  const allowed = plan.durations.find((duration) => findQuote(duration, quantityPerDay)?.allowed);
  return allowed ? allowed.days : plan.durations[0]?.days ?? null;
}

export function isPlanPurchasable(plan: AddonPurchasePlanOption): boolean {
  if (plan.blockedReason) return false;
  return plan.durations.some((duration) => duration.quotes.some((quote) => quote.allowed));
}

export function makeAddonPurchaseIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `addon-purchase:${crypto.randomUUID()}`;
  }
  return `addon-purchase:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function daysLabel(days: number): string {
  if (days === 1) return "يوم واحد";
  if (days === 2) return "يومان";
  if (days >= 3 && days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

export function unitsLabel(units: number): string {
  if (units === 1) return "وحدة واحدة";
  if (units === 2) return "وحدتان";
  if (units >= 3 && units <= 10) return `${units} وحدات`;
  return `${units} وحدة`;
}
