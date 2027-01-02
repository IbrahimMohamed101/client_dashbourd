export type SalesPeriod = "today" | "yesterday" | "week" | "month" | "custom";
export const SALES_PERIODS: { id: SalesPeriod; label: string }[] = [
  { id: "today", label: "النهارده" }, { id: "yesterday", label: "امبارح" },
  { id: "week", label: "آخر 7 أيام" }, { id: "month", label: "الشهر ده" }, { id: "custom", label: "تاريخ محدد" },
];
export function shiftBusinessDate(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}
/** Days are the server's business days: after midnight the shop may still be on yesterday. */
export function periodRange(period: Exclude<SalesPeriod, "custom">, businessDate: string) {
  if (period === "yesterday") {
    const day = shiftBusinessDate(businessDate, -1);
    return { from: day, to: day };
  }
  if (period === "week") return { from: shiftBusinessDate(businessDate, -6), to: businessDate };
  if (period === "month") return { from: businessDate.slice(0, 8) + "01", to: businessDate };
  return { from: businessDate, to: businessDate };
}
