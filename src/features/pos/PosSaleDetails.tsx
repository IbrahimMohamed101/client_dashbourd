import { useEffect, useState } from "react";
import { Printer, RotateCcw, ShoppingBasket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { formatPreviewAmount, type PosChannel } from "./previewCatalog";
import { posChannelLabel } from "./posSaleChannels";
import { getPosSaleTimeline, type PosAuditEvent, type PosRefund, type PosRefundStatus, type PosSaleRow } from "./financialApi";
import { posDateTime, posPaymentLabel } from "./posSalesFormat";

export function RefundStatusBadge({ status }: { status: PosRefundStatus }) {
  if (status === "none") return null;
  return <Badge variant={status === "full" ? "destructive" : "outline"}>
    {status === "full" ? "مرتجعة بالكامل" : "مرتجع جزئي"}
  </Badge>;
}

function eventText({ event, details }: PosAuditEvent, invoice: PosSaleRow) {
  const money = (value: unknown) => typeof value === "number" ? " · " + formatPreviewAmount(value) : "";
  if (event === "POS_SALE_ISSUED") return "صدرت الفاتورة" + money(details.totalHalalas);
  if (event === "POS_INVOICE_DISCOUNT") return "خصم على الفاتورة" + money(details.valueHalalas);
  if (event === "POS_LINE_DISCOUNT") {
    const line = invoice.lines.find(item => item.id === details.lineId);
    return "خصم على " + (line?.name ?? "صنف") + money(details.valueHalalas);
  }
  if (event === "POS_REFUND_RECORDED") {
    return `مرتجع ${String(details.number)}${money(details.amountHalalas)} · السبب: ${String(details.reason)}`;
  }
  if (event === "POS_RECEIPT_REPRINTED") return `اتطبعت نسخة من ${String(details.number)}`;
  return event;
}

/** Everything about one invoice in one place, and every action it still allows. */
export function PosSaleDetails({ invoice, channels, refundBlockedReason, onClose, onPrint, onPrintRefund, onRefund, onReorder }: {
  invoice: PosSaleRow;
  channels: readonly PosChannel[];
  /** Why this login cannot return it; null when it can. */
  refundBlockedReason: string | null;
  onClose: () => void;
  onPrint: () => void;
  onPrintRefund: (refund: PosRefund) => void;
  onRefund: () => void;
  onReorder?: () => void;
}) {
  const [timeline, setTimeline] = useState<{ events: PosAuditEvent[]; refunds: PosRefund[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void getPosSaleTimeline(invoice._id)
      .then(data => { if (active) setTimeline(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [invoice._id]);

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent dir="rtl" className="flex max-h-[92dvh] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden text-right">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex flex-wrap items-center gap-2">
            فاتورة <bdi>{invoice.number}</bdi> <RefundStatusBadge status={invoice.refundStatus} />
          </DialogTitle>
          <DialogDescription>
            {posDateTime(invoice.issuedAt)} · {posChannelLabel(invoice.channel, channels)}
            {invoice.externalOrderNumber && <> · طلب <bdi>{invoice.externalOrderNumber}</bdi></>}
            {" · "}{invoice.actor.name ?? invoice.actor.email}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
          <section aria-label="أصناف الفاتورة">
            <ul className="divide-y rounded-lg border">
              {invoice.lines.map(line => (
                <li key={line.id} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 break-words">{line.parentLineId ? "↳ " : ""}{line.name}
                    <span className="text-muted-foreground"> · {line.variantLabel} × {line.quantity}</span></span>
                  <span className="shrink-0 tabular-nums">{formatPreviewAmount(line.grossHalalas)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 px-3 text-sm">
              <div className="flex justify-between gap-3 text-base font-bold"><dt>الإجمالي شامل الضريبة</dt>
                <dd className="tabular-nums">{formatPreviewAmount(invoice.totals.grossHalalas)}</dd></div>
              <div className="flex justify-between gap-3 text-muted-foreground"><dt>الدفع</dt>
                <dd>{posPaymentLabel(invoice)}</dd></div>
              {invoice.refundedHalalas > 0 && <>
                <div className="flex justify-between gap-3 text-destructive"><dt>رجع للعميل</dt>
                  <dd className="tabular-nums">{formatPreviewAmount(invoice.refundedHalalas)}</dd></div>
                <div className="flex justify-between gap-3 font-semibold"><dt>الصافي</dt>
                  <dd className="tabular-nums">{formatPreviewAmount(invoice.totals.grossHalalas - invoice.refundedHalalas)}</dd></div>
              </>}
            </dl>
          </section>
          {timeline && timeline.refunds.length > 0 && (
            <section aria-label="إشعارات المرتجع" className="space-y-2">
              <h3 className="font-semibold">إشعارات المرتجع</h3>
              {timeline.refunds.map(refund => (
                <div key={refund._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span><bdi className="font-semibold">{refund.number}</bdi> · {formatPreviewAmount(refund.totals.grossHalalas)} · {refund.reason}</span>
                  <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => onPrintRefund(refund)}>
                    <Printer aria-hidden="true" className="size-4" /> طباعة الإشعار
                  </Button>
                </div>
              ))}
            </section>
          )}
          <section aria-label="سجل الفاتورة" className="space-y-2">
            <h3 className="font-semibold">اللي حصل على الفاتورة</h3>
            {failed ? <p role="alert" className="text-sm text-destructive">سجل الفاتورة محملش. اقفل وافتحها تاني.</p>
              : !timeline ? <p role="status" className="text-sm text-muted-foreground">جاري تحميل السجل…</p> : (
                <ol className="space-y-3 border-s ps-4">
                  {timeline.events.map(event => (
                    <li key={event._id} className="text-sm">
                      <p>{eventText(event, invoice)}</p>
                      <p className="text-xs text-muted-foreground">
                        {posDateTime(event.at)} · {event.actor.name ?? event.actor.email ?? "—"}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
          </section>
        </div>
        {refundBlockedReason && <p className="shrink-0 text-xs text-muted-foreground">{refundBlockedReason}</p>}
        <DialogFooter className="shrink-0 border-t pt-3">
          {onReorder && <Button type="button" variant="outline" className="min-h-12 gap-2" onClick={onReorder}>
            <ShoppingBasket aria-hidden="true" className="size-4" /> إعادة الطلب
          </Button>}
          {!refundBlockedReason && <Button type="button" variant="outline" className="min-h-12 gap-2" onClick={onRefund}>
            <RotateCcw aria-hidden="true" className="size-4" /> استرجاع
          </Button>}
          <Button type="button" className="min-h-12 gap-2" onClick={onPrint}>
            <Printer aria-hidden="true" className="size-4" /> طباعة نسخة
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
