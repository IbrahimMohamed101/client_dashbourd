import { useSyncExternalStore } from "react";

// Background menu refresh for the sale screen. The catalog is re-checked
// every minute so a newly published menu reaches an always-focused till.
// While the payment dialog is open the poll is switched OFF (the query
// option changes, which clears any interval already scheduled) and any
// in-flight catalog refetch is cancelled by the page, so a refresh can
// never close the dialog mid-sale.
export const POS_CATALOG_POLL_MS = 60_000;

let paymentOpen = false;
const listeners = new Set<() => void>();

export function setPosPaymentOpen(open: boolean) {
  if (paymentOpen === open) return;
  paymentOpen = open;
  listeners.forEach((listener) => listener());
}

export function isPosPaymentOpen() {
  return paymentOpen;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePosPaymentOpen() {
  return useSyncExternalStore(subscribe, isPosPaymentOpen, isPosPaymentOpen);
}

export function posCatalogRefetchInterval(open = paymentOpen): number | false {
  return open ? false : POS_CATALOG_POLL_MS;
}
