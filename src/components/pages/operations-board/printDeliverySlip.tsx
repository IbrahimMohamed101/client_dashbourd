import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { buildDeliverySlip } from "@/lib/deliverySlip";
import type { UnifiedQueueItem } from "@/types/dashboardOpsTypes";
import { DeliverySlipDocument } from "./DeliverySlipDocument";

const HOST_ID = "delivery-slip-print-host";
// Same 80mm thermal roll as the POS receipt (see PosInvoiceReceipt.printReceipt).
const ROLL_WIDTH_MM = 80;

const SLIP_CSS = `
  #${HOST_ID} { width: ${ROLL_WIDTH_MM}mm; height: 0; overflow: hidden; background: #fff; color: #000; }
  #${HOST_ID} .slip { box-sizing: border-box; width: 100%; padding: 2mm 4mm; font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; }
  #${HOST_ID} header { text-align: center; }
  #${HOST_ID} h1 { font-size: 14px; font-weight: 800; }
  #${HOST_ID} h2 { font-size: 12px; font-weight: 800; margin-top: 1mm; }
  #${HOST_ID} section { border-top: 1px dashed #000; margin-top: 2mm; padding-top: 2mm; }
  #${HOST_ID} .slip-reference { font-size: 18px; font-weight: 900; }
  #${HOST_ID} .slip-big { font-size: 15px; font-weight: 800; text-align: right; }
  #${HOST_ID} .slip-address { font-size: 13px; font-weight: 700; }
  #${HOST_ID} .slip-line { border-bottom: 1px dotted #000; padding: 1mm 0; break-inside: avoid; }
  #${HOST_ID} .slip-item { display: flex; justify-content: space-between; gap: 2mm; font-size: 13px; }
  #${HOST_ID} .slip-detail { font-size: 11px; }
  #${HOST_ID} .slip-qr { display: flex; flex-direction: column; align-items: center; gap: 1mm; margin-top: 2mm; font-size: 10px; }
  @media print {
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    body *:not(#${HOST_ID}):not(#${HOST_ID} *) { display: none !important; }
    #${HOST_ID} { height: auto; overflow: visible; margin: 0 auto 0 0; }
  }
`;

let cleanupPrevious: (() => void) | null = null;

/** Prints only the courier slip for one delivery, never the dashboard around it. */
export function printDeliverySlip(item: UnifiedQueueItem) {
  cleanupPrevious?.();

  const style = document.createElement("style");
  style.textContent = SLIP_CSS;
  document.head.appendChild(style);
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.setAttribute("aria-hidden", "true");
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => root.render(<DeliverySlipDocument slip={buildDeliverySlip(item)} />));

  const cleanup = () => {
    if (cleanupPrevious !== cleanup) return;
    cleanupPrevious = null;
    window.clearTimeout(timer);
    window.removeEventListener("afterprint", cleanup);
    root.unmount();
    host.remove();
    style.remove();
  };
  cleanupPrevious = cleanup;
  window.addEventListener("afterprint", cleanup);
  // Only tidies up for browsers that never fire afterprint.
  const timer = window.setTimeout(cleanup, 60_000);

  // The page is sized to the slip so a thermal printer neither clips it nor
  // feeds blank paper after it.
  const heightPx = host.firstElementChild?.getBoundingClientRect().height ?? 0;
  const heightMm = Math.max(ROLL_WIDTH_MM, Math.ceil((heightPx * 25.4) / 96) + 3);
  style.textContent += `@media print { @page { size: ${ROLL_WIDTH_MM}mm ${heightMm}mm; margin: 0; } }`;

  window.print();
}
