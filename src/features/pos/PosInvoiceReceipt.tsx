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
    const timer = window.setTimeout(() => window.print(), 250);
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
        <style>{String.raw`@media print {
          /*
           * The cashier printer is an 80mm thermal roll, not A4, and the roll
           * only advances as far as the laid-out content reaches. Two things
           * therefore matter here:
           *
           * 1. The page box must be the roll, not A4. On A4 (210mm wide) the
           *    browser placed the amount column of every "flex justify-between"
           *    row below past ~80mm, i.e. off the physical paper, so the labels
           *    printed with no values next to them.
           * 2. Everything that is not the receipt must be removed from the
           *    layout with display:none, NOT hidden with visibility:hidden.
           *    A hidden box keeps its layout space, and against a content-driven
           *    "auto" page height that empty space feeds out as a long blank
           *    strip that pushes the receipt past where the roll gets cut.
           *
           * With the other boxes actually gone, the receipt needs no
           * position:fixed escape hatch — it just lays out in normal flow.
           */
          @page { size: 80mm auto; margin: 3mm; }
          html, body {
            width: auto !important; height: auto !important;
            margin: 0 !important; padding: 0 !important;
            background: #fff !important;
          }
          /* Hide every element that is not the receipt, inside the receipt,
             or one of its ancestors. */
          body *:not(:has(#pos-printable-receipt)):not(#pos-printable-receipt):not(#pos-printable-receipt *) {
            display: none !important;
          }
          /* The ancestors that survive — notably the radix dialog shell, which
             centers itself with a CSS transform and clamps its own height —
             are flattened into plain blocks so nothing clips or offsets the
             receipt. */
          body :has(#pos-printable-receipt) {
            display: block !important; position: static !important; transform: none !important;
            width: auto !important; max-width: none !important;
            height: auto !important; max-height: none !important;
            overflow: visible !important;
            margin: 0 !important; padding: 0 !important;
            border: 0 !important; box-shadow: none !important; gap: 0 !important;
          }
          /*
           * Clamp the receipt to a column narrower than the roll and pin it to
           * the physical left edge (margin-right:auto, margin-left:0 — the box
           * is RTL, which would otherwise push a fixed-width block to the
           * right). This must not rely on the @page rule above: a thermal
           * driver is free to ignore the CSS page size and hand Chrome a wide
           * page box, and at full width the amount in each
           * "flex justify-between" row below lands ~800px away from its label,
           * i.e. far off the side of the physical paper — which is exactly how
           * every amount went missing while its label still printed. At a
           * fixed 72mm the label and amount stay on the same strip of paper
           * whatever page box the driver picks.
           */
          #pos-printable-receipt {
            display: block !important; position: static !important;
            width: 72mm !important; max-width: 72mm !important;
            height: auto !important; max-height: none !important; overflow: visible !important;
            margin: 0 auto 0 0 !important; padding: 0 !important;
            font-size: 11px; line-height: 1.35;
            color: #000 !important; background: #fff !important;
          }
          #pos-printable-receipt img { height: 36px !important; width: 36px !important; }
          #pos-printable-receipt table { width: 100%; table-layout: fixed; border-collapse: collapse; }
          #pos-printable-receipt th, #pos-printable-receipt td {
            border-bottom: 1px solid #aaa; padding: 3px 2px; font-size: 10px;
            overflow-wrap: break-word;
          }
          #pos-printable-receipt .flex.justify-between { gap: 4px; }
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
          <Button type="button" variant="outline" className={justIssued ? "min-h-12 gap-2" : undefined} onClick={() => window.print()}>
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
