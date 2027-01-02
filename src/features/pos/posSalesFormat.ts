import type { PosInvoice } from "./financialApi";
import { formatPreviewAmount } from "./previewCatalog";

const dateTime = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  timeZone: "Asia/Riyadh", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});
const dateTimeYear = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  timeZone: "Asia/Riyadh", year: "numeric", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
});
/** Shop time, whatever the device is set to. The year shows only when it is not this one. */
export function posDateTime(value: string) {
  const date = new Date(value);
  return (date.getFullYear() === new Date().getFullYear() ? dateTime : dateTimeYear).format(date);
}
export function posPaymentLabel({ tender }: Pick<PosInvoice, "tender">) {
  if (tender.method === "cash") return "كاش";
  if (tender.method === "network") return "شبكة";
  if (tender.method === "split") {
    return `شبكة ${formatPreviewAmount(tender.networkHalalas ?? 0)} + كاش ${formatPreviewAmount(tender.cashHalalas ?? 0)}`;
  }
  return "على التطبيق";
}
