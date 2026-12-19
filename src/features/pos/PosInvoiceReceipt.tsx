import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Plus, Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { formatPreviewAmount, type PosChannel } from "./previewCatalog";
import { posChannelLabel } from "./posSaleChannels";

const legacyServiceModeNames: Record<string, string> = {
  "dine-in": "محلي", takeaway: "سفري", delivery: "توصيل",
};
import type { PosInvoice, PosRefund, PosSeller } from "./financialApi";

type Document = PosInvoice | PosRefund;
const fallbackSeller: PosSeller = {
  legalNameAr: "مؤسسة بيسيك دايت", legalNameEn: "Basic Diet Establishment",
  vatRegistrationNumber: "313015429700003", crNumber: "7050136014",
  addressAr: "جدة - حي الصفا - المغيرة بن عبدالله - 23455",
  addressEn: "Jeddah - As Safa Dist",
};
function amount(halalas: number) { return formatPreviewAmount(halalas); }

const PRINT_HOST_ID = "pos-print-host";
const PRINT_PAGE_STYLE_ID = "pos-print-page";
// The roll is 80mm wide; the print head covers ~72mm of it, so the receipt
// keeps a 4mm gutter on each side (80 - 2*4 = 72mm of text).
const ROLL_WIDTH_MM = 80;

/*
 * Print a copy of the receipt from a host mounted on <body> rather than from
 * where it sits, and give that host a page box of its own.
 *
 * Two separate things were breaking the printed receipt on the 80mm roll:
 *
 * 1. The receipt lives inside the radix dialog, which centers itself with a
 *    CSS translate and clips its own height. A translated ancestor is the
 *    containing block for position:fixed/absolute, so any attempt to anchor
 *    the receipt to the page from inside the dialog resolved against the
 *    translated box instead and landed off the paper.
 *
 * 2. Without an explicit @page size the browser lays the receipt out inside
 *    whatever page box the printer driver reports, which on a thermal driver
 *    is often wider than the roll. Every "justify-between" total then puts its
 *    amount at the far edge of that page box — past the physical paper — so the
 *    labels printed with no amounts next to them. Declaring the page size as
 *    the roll width, with a height measured from the receipt itself, makes the
 *    page box the receipt: the browser then maps that page onto the paper
 *    instead of laying the receipt out across a wider canvas and clipping it.
 */
function printReceipt() {
  const source = document.getElementById("pos-printable-receipt");
  if (!source) { window.print(); return; }
  document.getElementById(PRINT_HOST_ID)?.remove();

  const host = document.createElement("div");
  host.id = PRINT_HOST_ID;
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  clone.setAttribute("dir", "rtl");
  host.appendChild(clone);
  document.body.appendChild(host);

  const print = () => {
    // The host is laid out at the roll width on screen too (hidden, see the
    // stylesheet), so this measurement is the printed height.
    const heightPx = clone.getBoundingClientRect().height;
    const heightMm = Math.max(40, Math.ceil((heightPx * 25.4) / 96) + 3);
    let pageStyle = document.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
    if (!pageStyle) {
      pageStyle = document.createElement("style");
      pageStyle.id = PRINT_PAGE_STYLE_ID;
      document.head.appendChild(pageStyle);
    }
    pageStyle.textContent =
      `@media print { @page { size: ${ROLL_WIDTH_MM}mm ${heightMm}mm; margin: 0; } }`;

    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      window.removeEventListener("afterprint", cleanup);
      document.getElementById(PRINT_HOST_ID)?.remove();
      document.getElementById(PRINT_PAGE_STYLE_ID)?.remove();
    };
    window.addEventListener("afterprint", cleanup);
    try {
      window.print();
    } finally {
      // The host is invisible on screen, so a browser that never fires
      // afterprint leaves nothing behind but a hidden node; the timeout only
      // tidies it up long after the print dialog is gone.
      window.setTimeout(cleanup, 60000);
    }
  };

  // Measure with the real webfont in place, otherwise the height (and so the
  // page box) is computed for a fallback font. When the fonts are already
  // loaded (the normal case) print straight away, so the click stays a single
  // synchronous print call.
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (fonts && fonts.status !== "loaded" && fonts.ready) {
    fonts.ready.then(print, print);
  } else {
    print();
  }
}

export function PosTaxDocumentReceipt({ doc, onClose, onRefund, channels, justIssued = false, autoPrint = false }: {
  doc: Document;
  onClose: () => void;
  onRefund?: () => void;
  channels?: readonly PosChannel[];
  justIssued?: boolean;
  autoPrint?: boolean;
}) {
  // Print once per issued document, after the dialog has painted. The effect
  // only re-runs when the document changes; cleanup cancels a pending print
  // (also keeps React StrictMode's double-invoke to a single print).
  useEffect(() => {
    if (!autoPrint || !justIssued) return;
    const timer = window.setTimeout(() => printReceipt(), 250);
    return () => window.clearTimeout(timer);
  }, [autoPrint, justIssued, doc._id]);
  const credit = "invoiceNumber" in doc;
  const staging = doc.documentType === "STAGING_TEST_NON_TAX" ||
    doc.documentKind === "STAGING_TEST_NON_TAX" ||
    doc.number.startsWith("STG-");
  const seller = doc.seller ?? fallbackSeller;
  const totals = doc.totals;
  const issuedAt = credit ? doc.recordedAt : doc.issuedAt;
  const lineItems = credit ? doc.lines : doc.lines;
  const discount = credit ? 0 : (doc.totals.totalDiscountHalalas ?? 0);
  const beforeDiscount = credit ? totals.grossHalalas : doc.totals.beforeDiscountHalalas;
  const payment = credit
    ? (doc.method === "cash" ? "كاش" : doc.method === "network" ? "شبكة" : "خارجي")
    : (doc.tender.method === "cash" ? "كاش" : doc.tender.method === "network" ? "شبكة" : "تطبيق توصيل");
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent dir="rtl" className="flex max-h-[92dvh] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden text-right">
        <DialogHeader>
          <DialogTitle>{credit ? "إشعار دائن" : "فاتورة"} {doc.number}</DialogTitle>
          <DialogDescription>{staging ? "تجريبية — Staging. لا تمثل مستندًا ضريبيًا مُصدرًا." : "مستند نقطة البيع — بيانات المبالغ والرمز من السيرفر."}</DialogDescription>
        </DialogHeader>
        {/*
          * #pos-print-host is the copy printReceipt() mounts on <body>. Its
          * layout rules live OUTSIDE the @media print block on purpose: the
          * host is laid out at the roll width while it is still hidden on
          * screen, so printReceipt() can measure the height it will print at
          * and size the @page box to it. Only the "show the host, hide the
          * app" switch is print-only.
          */}
        <style>{String.raw`
          #pos-print-host {
            width: ${ROLL_WIDTH_MM}mm; max-width: ${ROLL_WIDTH_MM}mm;
            height: 0; overflow: hidden;
            margin: 0; padding: 0; border: 0;
            background: #fff; color: #000;
            direction: rtl;
            font-family: inherit;
            font-size: 11px; line-height: 1.3;
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
          #pos-print-host .pos-receipt {
            box-sizing: border-box;
            width: 100%; padding: 0 4mm;
            background: #fff; color: #000;
            font-size: 11px; line-height: 1.3;
          }
          #pos-print-host .pos-receipt img { height: 30px !important; width: 30px !important; }
          #pos-print-host .pos-title { font-size: 15px !important; line-height: 1.25; text-wrap: balance; }
          #pos-print-host table { width: 100%; table-layout: fixed; border-collapse: collapse; }
          #pos-print-host th, #pos-print-host td {
            padding: 2px 1px; font-size: 10px; overflow-wrap: anywhere;
          }
          #pos-print-host .pos-amount { white-space: nowrap; font-variant-numeric: tabular-nums; }
          #pos-print-host .pos-total-row { display: flex; justify-content: space-between; gap: 4px; }
          #pos-print-host .pos-total-row > span { min-width: 0; }
          @media print {
            html, body {
              margin: 0 !important; padding: 0 !important;
              background: #fff !important;
            }
            /*
             * Everything except the print host and its contents. A
             * "body > *" rule is not enough: the app is mounted inside a
             * display:contents wrapper, so its content are grandchildren of
             * <body> and a child selector leaves the whole dashboard visible.
             * display:none (not visibility:hidden) so no hidden-but-laid-out
             * boxes feed blank paper out ahead of the receipt.
             */
            body *:not(#pos-print-host):not(#pos-print-host *) { display: none !important; }
            #pos-print-host {
              height: auto !important; overflow: visible !important;
              position: static !important;
              /*
               * A normal block at the top of the page, pinned to the physical
               * LEFT edge (the side the print head starts from) even if a
               * driver ignores @page and hands the browser a page box wider
               * than the roll: the auto right margin absorbs the extra width.
               * Static rather than absolute so a height that comes out a few
               * millimetres short runs onto a second page instead of being
               * clipped away.
               */
              width: 80mm !important; max-width: 80mm !important;
              margin: 0 auto 0 0 !important; padding: 0 !important;
            }
            #pos-print-host * { visibility: visible !important; overflow: visible !important; }
          }
        `}</style>
        {justIssued && !credit && (
          <div role="status" className="flex shrink-0 items-center justify-between gap-3 rounded-xl bg-primary/10 p-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 aria-hidden="true" className="size-7 text-primary" />
              <div>
                <p className="text-base font-bold">تم البيع بنجاح</p>
                <p className="text-xs text-muted-foreground">{payment} · {amount(totals.grossHalalas)}</p>
              </div>
            </div>
            {doc.tender.method === "cash" && (doc.tender.changeHalalas ?? 0) > 0 && (
              <div className="text-left">
                <p className="text-xs font-semibold">الباقي للعميل</p>
                <p className="text-2xl font-extrabold tabular-nums">{amount(doc.tender.changeHalalas ?? 0)}</p>
              </div>
            )}
          </div>
        )}
        <section id="pos-printable-receipt" dir="rtl" className="pos-receipt min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-white p-4 text-sm text-black" aria-label="مستند نقطة البيع">
          <div className="text-center">
            <img src="/logo.png" alt="" className="mx-auto mb-1 h-16 w-16 object-contain" />
            <p className="text-base font-bold leading-tight">{seller.legalNameAr}</p>
            <p className="text-xs">{seller.legalNameEn}</p>
            <p className="text-xs">{seller.addressAr}</p>
            <p className="text-xs">السجل التجاري: <b dir="ltr">{seller.crNumber}</b></p>
            <p className="text-xs">الرقم الضريبي: <b dir="ltr">{seller.vatRegistrationNumber}</b></p>
            <h2 className="pos-title my-2 border-y py-2 text-xl font-extrabold">
              {credit ? "إشعار دائن — Credit Note" : "فاتورة ضريبية — Tax Invoice"}
            </h2>
            {staging && <p className="mb-2 border border-dashed p-2 font-bold">تجريبية — Staging · STAGING_TEST_NON_TAX</p>}
          </div>
          <div className="grid gap-0.5 text-xs">
            <p>الرقم: <strong dir="ltr">{doc.number}</strong></p>
            {credit && <p>الفاتورة الأصلية: <b dir="ltr">{doc.invoiceNumber}</b></p>}
            <p>تاريخ الإصدار: {new Date(issuedAt).toLocaleString("ar-SA-u-nu-latn")}</p>
            {!credit && <p>قناة البيع: {posChannelLabel(doc.channel, channels)}</p>}
            {!credit && legacyServiceModeNames[doc.serviceMode] && (
              <p>نوع الطلب: {legacyServiceModeNames[doc.serviceMode]}</p>
            )}
          </div>
          <table className="w-full table-fixed text-xs">
            <thead><tr><th className="w-[42%] text-right">الصنف / الإضافة</th><th>العدد</th><th>الضريبة</th><th>الشامل</th></tr></thead>
            <tbody>{lineItems.map((line, i) => (
              <tr key={("lineId" in line ? line.lineId : line.id) + i}>
                <td className="break-words py-1">{"parentLineId" in line && line.parentLineId ? "إضافة: " : ""}{line.name} {line.variantLabel ? "— " + line.variantLabel : ""}</td>
                <td className="pos-amount tabular-nums">{line.quantity}</td>
                <td className="pos-amount tabular-nums">{amount(line.vatHalalas)}</td>
                <td className="pos-amount font-semibold tabular-nums">{amount(line.grossHalalas)}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="space-y-1 border-t pt-2 text-xs">
            <div className="pos-total-row flex justify-between gap-1"><span>قبل الخصم (شامل الضريبة)</span><b className="pos-amount tabular-nums">{amount(beforeDiscount)}</b></div>
            <div className="pos-total-row flex justify-between gap-1"><span>الخصم</span><b className="pos-amount tabular-nums">{amount(discount)}</b></div>
            <div className="pos-total-row flex justify-between gap-1"><span>الإجمالي قبل الضريبة</span><b className="pos-amount tabular-nums">{amount(totals.netHalalas)}</b></div>
            <div className="pos-total-row flex justify-between gap-1"><span>ضريبة القيمة المضافة (15%)</span><b className="pos-amount tabular-nums">{amount(totals.vatHalalas)}</b></div>
            <div className="pos-total-row flex justify-between gap-1 border-t pt-1 text-sm font-bold"><span>{credit ? "إجمالي الإشعار الدائن" : "الإجمالي شامل الضريبة"}</span><span className="pos-amount tabular-nums">{amount(totals.grossHalalas)}</span></div>
          </div>
          <p className="text-xs">طريقة {credit ? "المرتجع" : "الدفع"}: {payment}</p>
          {credit && <p className="text-xs">سبب المرتجع: {doc.reason}</p>}
          {doc.qrPayloadBase64 && <div className="flex flex-col items-center gap-1 border-t pt-3">
            <QRCodeSVG value={doc.qrPayloadBase64} size={120} marginSize={1} />
            <span className="text-[9px]">رمز QR الضريبي (TLV)</span>
          </div>}
          <p className="border-t pt-2 text-center text-[10px]">
            {staging ? "مستند تجريبي — غير ضريبي" : credit ? "هذا إشعار دائن للفاتورة المذكورة أعلاه." : "شكرًا لتعاملكم مع بيسك دايت"}
          </p>
        </section>
        <DialogFooter className="shrink-0 border-t pt-3">
          {!credit && onRefund && <Button type="button" variant="outline" onClick={onRefund}>تسجيل مرتجع</Button>}
          <Button type="button" variant="outline" className={justIssued ? "min-h-12 gap-2" : undefined} onClick={() => printReceipt()}>
            {justIssued && <Printer aria-hidden="true" className="size-4" />}طباعة
          </Button>
          {justIssued ? (
            <Button type="button" autoFocus className="min-h-12 flex-1 gap-2 text-base font-bold" onClick={onClose}>
              <Plus aria-hidden="true" className="size-5" /> طلب جديد
            </Button>
          ) : <Button type="button" onClick={onClose}>إغلاق</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export function PosInvoiceReceipt({ invoice, onClose, onRefund, channels, justIssued, autoPrint }: {
  invoice: PosInvoice; onClose: () => void; onRefund?: () => void;
  channels?: readonly PosChannel[]; justIssued?: boolean; autoPrint?: boolean;
}) {
  return <PosTaxDocumentReceipt doc={invoice} onClose={onClose} onRefund={onRefund} channels={channels}
    justIssued={justIssued} autoPrint={autoPrint} />;
}
export function PosCreditNoteReceipt({ refund, onClose }: {
  refund: PosRefund; onClose: () => void;
}) {
  return <PosTaxDocumentReceipt doc={refund} onClose={onClose} />;
}
