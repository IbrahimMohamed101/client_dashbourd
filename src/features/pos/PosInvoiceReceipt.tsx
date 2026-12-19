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

/*
 * Print a copy of the receipt mounted directly on <body> rather than printing
 * it where it sits.
 *
 * The receipt lives inside the radix dialog, which centers itself with
 * "-translate-x-1/2 -translate-y-1/2". That lands on the standalone CSS
 * `translate` property, and it is additionally driven by the dialog's
 * open/close animations — so it cannot be neutralized from a print
 * stylesheet, not even with `translate: none !important` (verified against
 * the production page: the override applies to every other property on the
 * element and is ignored for `translate`). A translated ancestor is also the
 * containing block for `position: fixed/absolute`, so any attempt to anchor
 * the receipt to the page from inside the dialog resolves against the
 * translated box instead and lands off the paper — which printed blank pages.
 *
 * Cloning onto <body> sidesteps the dialog entirely, and matches how the
 * subscription cashier invoice (SubscriptionInvoiceDialog) already prints.
 */
function printReceipt() {
  const source = document.getElementById("pos-printable-receipt");
  if (!source) { window.print(); return; }
  document.getElementById(PRINT_HOST_ID)?.remove();

  const host = document.createElement("div");
  host.id = PRINT_HOST_ID;
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  host.appendChild(clone);
  document.body.appendChild(host);

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.removeEventListener("afterprint", cleanup);
    host.remove();
  };
  window.addEventListener("afterprint", cleanup);
  try {
    window.print();
  } finally {
    // Browsers that run print() synchronously have already fired afterprint
    // here; the timeout only covers the ones that do not fire it at all, so
    // the clone can never be left behind in the live DOM.
    window.setTimeout(cleanup, 1000);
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
          * Same shape as the subscription cashier invoice's print stylesheet,
          * which already prints correctly on this 80mm thermal roll: an
          * absolutely positioned print root at the top of the page (centred),
          * clamped to 80mm, with "@page { margin: 0 }" so the driver's own
          * paper width decides the page box.
          *
          * The root here is #pos-print-host — the copy that printReceipt()
          * mounts on <body>. Everything else is removed with display:none
          * rather than visibility:hidden, so no hidden-but-still-laid-out
          * boxes feed blank paper out ahead of the receipt.
          */}
        <style>{String.raw`@media print {
          html, body {
            margin: 0 !important; padding: 0 !important;
            background: #fff !important;
          }
          /*
           * While this radix dialog is open, react-remove-scroll locks the page
           * with "body[data-scroll-locked] { position: relative !important;
           * margin-right: <scrollbar width>px !important; overflow: hidden
           * !important }". That selector outranks the plain "body" rule above,
           * so in print <body> stayed position:relative with a scrollbar-wide
           * right margin (about 4-5mm on a Windows cashier PC). <body> then
           * became the containing block of #pos-print-host, and "right: 0"
           * anchored the receipt that far left of the paper's edge: the left
           * side of every line (amounts, the last table column) fell off the
           * roll. The subscription invoice is not a radix dialog, so it never
           * gets the lock and prints fine. "html body[...]" outranks the lock.
           */
          html body, html body[data-scroll-locked] {
            position: static !important;
            margin: 0 !important; padding: 0 !important;
            overflow: visible !important;
          }
          /*
           * Every element except the print host and its contents. A
           * "body > *" rule is not enough: the app is mounted inside a
           * display:contents wrapper, so its content are grandchildren of
           * <body> and a child selector leaves the whole dashboard visible
           * (measured: 975 elements still rendered). The host is a direct
           * child of <body>, so no ancestor needs to survive this.
           */
          body *:not(#pos-print-host):not(#pos-print-host *) { display: none !important; }
          #pos-print-host {
            /*
             * Centred on the page box: a thermal driver usually maps the 80mm
             * roll's 72mm print head to the middle of the paper, so centring
             * keeps both sides inside it whether the driver reports 80mm or
             * 72mm paper.
             */
            position: absolute !important;
            top: 0 !important; right: 0 !important; left: 0 !important;
            /*
             * 72mm, not the roll's full 80mm: an 80mm thermal head prints
             * 72mm (576 dots at 203dpi) and clips the rest. At 80mm the
             * trailing edge of each amount was cut on the physical receipt
             * ("2.00 ر.س" printed as "2.00 ر,", the "الشامل" column header
             * as "الشا").
             */
            width: auto !important; max-width: 72mm !important;
            margin: 0 auto !important; padding: 0 !important;
            border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
            background: #fff !important; color: #000 !important;
            font-size: 11px; line-height: 1.35;
            -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
          }
          #pos-print-host * { visibility: visible !important; overflow: visible !important; }
          /* The receipt's on-screen 16px padding wastes ~8mm of a 72mm strip. */
          #pos-print-host > section { padding: 2mm !important; }
          #pos-print-host img { height: 36px !important; width: 36px !important; }
          #pos-print-host table { width: 100%; table-layout: fixed; border-collapse: collapse; }
          #pos-print-host th, #pos-print-host td {
            border-bottom: 1px solid #aaa; padding: 3px 2px; font-size: 10px;
            overflow-wrap: break-word;
          }
          @page { margin: 0; }
        }`}</style>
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
        <section id="pos-printable-receipt" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-white p-4 text-sm text-black" aria-label="مستند نقطة البيع">
          <div className="text-center">
            <img src="/logo.png" alt="" className="mx-auto mb-2 h-16 w-16 object-contain" />
            <p className="text-lg font-bold">{seller.legalNameAr}</p>
            <p>{seller.legalNameEn}</p>
            <p>{seller.addressAr}</p>
            <p>السجل التجاري: <b dir="ltr">{seller.crNumber}</b></p>
            <p>الرقم الضريبي: <b dir="ltr">{seller.vatRegistrationNumber}</b></p>
            <h2 className="my-3 border-y py-3 text-xl font-extrabold">
              {credit ? "إشعار دائن — Credit Note" : "فاتورة ضريبية — Tax Invoice"}
            </h2>
            {staging && <p className="mb-2 border border-dashed p-2 font-bold">تجريبية — Staging · STAGING_TEST_NON_TAX</p>}
          </div>
          <div className="grid gap-1">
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
                <td className="break-words py-2">{"parentLineId" in line && line.parentLineId ? "إضافة: " : ""}{line.name} {line.variantLabel ? "— " + line.variantLabel : ""}</td>
                <td>{line.quantity}</td>
                <td>{amount(line.vatHalalas)}</td>
                <td className="font-semibold">{amount(line.grossHalalas)}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="space-y-2 border-t pt-3">
            <div className="flex justify-between"><span>قبل الخصم (شامل الضريبة)</span><b>{amount(beforeDiscount)}</b></div>
            <div className="flex justify-between"><span>الخصم</span><b>{amount(discount)}</b></div>
            <div className="flex justify-between"><span>الإجمالي قبل الضريبة</span><b>{amount(totals.netHalalas)}</b></div>
            <div className="flex justify-between"><span>ضريبة القيمة المضافة (15%)</span><b>{amount(totals.vatHalalas)}</b></div>
            <div className="flex justify-between border-t pt-2 text-lg font-bold"><span>{credit ? "إجمالي الإشعار الدائن" : "الإجمالي شامل الضريبة"}</span><span>{amount(totals.grossHalalas)}</span></div>
          </div>
          <p>طريقة {credit ? "المرتجع" : "الدفع"}: {payment}</p>
          {credit && <p>سبب المرتجع: {doc.reason}</p>}
          {doc.qrPayloadBase64 && <div className="flex flex-col items-center gap-1 border-t pt-4">
            <QRCodeSVG value={doc.qrPayloadBase64} size={140} marginSize={1} />
            <span className="text-xs">رمز QR الضريبي (TLV)</span>
          </div>}
          <p className="border-t pt-3 text-center text-xs">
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
