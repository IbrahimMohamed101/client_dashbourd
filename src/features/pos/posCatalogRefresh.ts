// Background menu refresh for the sale screen. The catalog is re-checked
// every minute so a newly published menu reaches an always-focused till,
// but never while the payment dialog is open, so polling cannot interrupt
// a sale that is being confirmed.
export const POS_CATALOG_POLL_MS = 60_000;

let paymentOpen = false;

export function setPosPaymentOpen(open: boolean) {
  paymentOpen = open;
}

export function posCatalogRefetchInterval(): number | false {
  return paymentOpen ? false : POS_CATALOG_POLL_MS;
}
