const NO_SALE_RECORDED = "لم يتم تسجيل أي عملية بيع.";
const FINANCE_QUOTE_MESSAGES: Record<string, string> = {
  POS_CATALOG_CONFLICT: "تم نشر منيو أحدث. حدّث الصفحة وراجع السعر القديم والجديد قبل الاعتماد.",
  POS_PRICE_UNAVAILABLE: "الصنف أو الإضافة غير مسعّرة في هذه القناة؛ غيّر القناة أو احذفها.",
  POS_PRODUCT_UNAVAILABLE: "صنف أو حجم في السلة لم يعد متاحًا. راجع المنيو المنشور.",
  POS_ADDON_UNAVAILABLE: "إضافة في السلة لم تعد متاحة لهذا الصنف.",
  POS_QUOTE_INVALID: "راجع الأحجام والكميات وأصناف السلة.",
};
/** Code-specific guidance for the automatic invoice quote; always states no sale was recorded. */
export function financeQuoteErrorMessage(
  error: { code?: string; status?: number; message?: string }, isTaxInvoice: boolean,
) {
  const specific = FINANCE_QUOTE_MESSAGES[error.code ?? ""]
    ?? (error.status === 401 || error.status === 403
      ? "الجلسة أو الصلاحيات غير صالحة. سجّل الدخول مرة أخرى."
      : error.message
        || (isTaxInvoice ? "تعذر الاتصال بالسيرفر." : "تعذر الاتصال بتسعير Staging."));
  return specific.includes(NO_SALE_RECORDED) ? specific : specific + " " + NO_SALE_RECORDED;
}

