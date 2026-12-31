import type { PosInvoice } from "./financialApi";

export function refundDefaultMethod(method: PosInvoice["tender"]["method"]): "cash" | "network" | "external" | null {
  // Paid both ways: only the cashier knows how the money goes back.
  if (method === "split") return null;
  return method === "cash" ? "cash" : method === "network" ? "network" : "external";
}

/** One tap for the usual cases; the text stays editable for anything else. */
export const REFUND_REASONS = [
  "الطلب اتسجل غلط", "طريقة الدفع اتسجلت غلط", "العميل لغى الطلب", "مشكلة في جودة الصنف", "صنف ناقص",
] as const;
