import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { parseApiError } from "@/lib/apiErrors";
import { formatPreviewAmount } from "./previewCatalog";
import { estimateRefundGrossHalalas } from "./posRefundEstimate";
import { REFUND_REASONS, refundDefaultMethod } from "./posRefundMethods";
import {
  listPosRefunds, recordPosRefund, getPosRefund, getPosOperation, getActivePosOperation, abandonPosOperation,
  type PosInvoice, type PosRefund, type PosRefundRequest,
} from "./financialApi";

export function PosRefundDialog({ invoice, operatorId, canReturnStaffMeal = false, onClose, onRecorded }: {
  invoice: PosInvoice;
  /** Cancelling a free staff meal gives it back for the day; managers only. */
  canReturnStaffMeal?: boolean;
  operatorId?: string | null;
  onClose: () => void;
  onRecorded: (refund: PosRefund) => void;
}) {
  const [prior, setPrior] = useState<PosRefund[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<"cash" | "network" | "external" | null>(() => refundDefaultMethod(invoice.tender.method));
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const inFlight = useRef(false);
  const storageKey = operatorId && /^[a-zA-Z0-9_-]{1,128}$/.test(operatorId)
    ? "basicdiet:pos:pending-refund:v1:" + operatorId : null;
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    // A page refresh must not hide an unresolved refund behind an empty form.
    try {
      const data = storageKey ? sessionStorage.getItem(storageKey) : null;
      const priorAttempt = data ? JSON.parse(data) as { key?: unknown; signature?: unknown } : null;
      if (typeof priorAttempt?.key === "string" && typeof priorAttempt?.signature === "string") {
        setUnknown(true);
        setFailed("هناك محاولة مرتجع سابقة لم تُحسم. تحقق من نتيجتها قبل تسجيل مرتجع جديد.");
      }
    } catch { /* Storage is optional; server-side pending fence still applies. */ }
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    void listPosRefunds(invoice._id).then(data => {
      if (active) { setPrior(data); setLoading(false); }
    }).catch(() => {
      if (active) { setLoading(false); setLoadFailed(true); setFailed("تعذر تحميل المرتجعات السابقة؛ لا يمكن اعتماد مرتجع جديد."); }
    });
    return () => { active = false; };
  }, [invoice._id]);

  const remaining = (lineId: string, original: number) =>
    Math.max(0, original - prior.reduce((sum, refund) => sum
      + refund.lines.filter(line => line.lineId === lineId)
        .reduce((q, line) => q + line.quantity, 0), 0));

  // The free staff meal stays out of a cashier's full return; the server says so too.
  const returnable = (line: PosInvoice["lines"][number]) =>
    invoice.staff?.freeMeal?.lineId === line.id && !canReturnStaffMeal ? 0 : remaining(line.id, line.quantity);
  const fullQuantities = Object.fromEntries(invoice.lines.map(line => [line.id, returnable(line)]));
  const hasReturnable = Object.values(fullQuantities).some(quantity => quantity > 0);
  const fullSelected = hasReturnable
    && invoice.lines.every(line => (quantities[line.id] ?? 0) === fullQuantities[line.id]);

  const lines = invoice.lines
    .map(line => ({ lineId: line.id, quantity: quantities[line.id] ?? 0 }))
    .filter(line => line.quantity > 0);
  const refundGrossHalalas = estimateRefundGrossHalalas(invoice, prior, lines);
  const valid = !loading && !loadFailed && method !== null && reason.trim().length >= 3 && lines.length > 0
    && lines.every(line => line.quantity <= remaining(line.lineId,
      invoice.lines.find(item => item.id === line.lineId)!.quantity));
  type Pending = { signature: string; key: string };
  function readPending(): Pending | null {
    try {
      const raw = storageKey ? sessionStorage.getItem(storageKey) : null;
      if (!raw || raw.length > 20000) return null;
      const parsed = JSON.parse(raw) as { signature?: unknown; key?: unknown };
      if (typeof parsed.signature !== "string" || typeof parsed.key !== "string"
        || !/^[a-zA-Z0-9_-]{16,128}$/.test(parsed.key)) return null;
      return { signature: parsed.signature, key: parsed.key };
    } catch { return null; }
  }
  function clearPending() {
    if (storageKey) {
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage blocked. */ }
    }
    attempt.current = null;
    setUnknown(false);
  }
  async function settlePending(pending: Pending): Promise<"cleared" | "recovered" | "blocked"> {
    if (inFlight.current) return "blocked";
    inFlight.current = true;
    setBusy(true);
    setFailed(null);
    try {
      // A 404 response never means the original HTTP request cannot still arrive.
      const inspected = await getPosOperation(pending.key);
      if (inspected?.status === "rejected" || inspected?.status === "abandoned") {
        clearPending();
        return "cleared";
      }
      const settled = inspected?.status === "committed"
        ? inspected : await abandonPosOperation(pending.key, "refund");
      if (settled.status === "committed" && settled.resultId) {
        const refund = await getPosRefund(settled.resultId);
        clearPending();
        onRecorded(refund);
        return "recovered";
      }
      if (settled.status === "abandoned" || settled.status === "rejected") {
        clearPending();
        return "cleared";
      }
      setFailed("المرتجع السابق لم يُحسم. اضغط «إلغاء المحاولة».");
      setUnknown(true);
      return "blocked";
    } catch {
      setFailed("تعذر التأكد من المرتجع السابق. لا تُسجل مرتجعًا ثانيًا؛ أعد المحاولة عند عودة الاتصال.");
      setUnknown(true);
      return "blocked";
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function closeSafely() {
    if (busy || inFlight.current) return;
    const pending = attempt.current ?? readPending();
    if (!pending) { onClose(); return; }
    const state = await settlePending(pending);
    if (state === "cleared") onClose();
  }
  async function submit() {
    if (!valid || method === null || busy || inFlight.current) return;
    const body: PosRefundRequest = {
      invoiceId: invoice._id, reason: reason.trim(), method, lines,
    };
    const signature = JSON.stringify(body);
    const previous = attempt.current ?? readPending();
    if (previous && previous.signature !== signature) {
      const state = await settlePending(previous);
      if (state !== "cleared") return;
    }
    if (!previous || previous.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
      if (storageKey) {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify({ ...attempt.current, at: Date.now() }));
        } catch { /* In-memory key still prevents duplicate clicks. */ }
      }
    } else attempt.current = previous;
    inFlight.current = true;
    setBusy(true);
    setFailed(null);
    try {
      const refund = await recordPosRefund(body, attempt.current!.key);
      clearPending();
      onRecorded(refund);
    } catch (cause) {
      const error = parseApiError(cause);
      if (error.code === "POS_OPERATION_PENDING") {
        // A different unresolved key may belong to this same cashier,
        // e.g. after a tab crash. Recover the REAL pending key first.
        try {
          const active = await getActivePosOperation("refund");
          if (active && attempt.current?.key !== active.key) {
            attempt.current = { signature: "", key: active.key };
            if (storageKey) {
              try { sessionStorage.setItem(storageKey,
                JSON.stringify({ ...attempt.current, at: Date.now() })); } catch { /* blocked */ }
            }
          }
        } catch { /* Preserve uncertainty until connectivity is restored. */ }
      }
      if (error.status !== undefined && error.status >= 400 && error.status < 500
        && error.code && error.code !== "POS_OPERATION_PENDING") {
        clearPending();
        setFailed(error.message);
      } else {
        setUnknown(true);
        setFailed("نتيجة تسجيل المرتجع غير مؤكدة. أعد المحاولة أو تحقق قبل أي مرتجع جديد.");
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) void closeSafely(); }}>
      <DialogContent dir="rtl" className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-2xl flex-col overflow-hidden text-right">
        <DialogHeader className="shrink-0">
          <DialogTitle>مرتجع الفاتورة {invoice.number}</DialogTitle>
          <DialogDescription>
            رد الأموال يتم خارج POS. يتم تسجيل مستند مرتجع منفصل بسبب إجباري.
          </DialogDescription>
        </DialogHeader>
        <section aria-label="تفاصيل المرتجع" className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {loading ? <p role="status">جاري تحميل الكميات المرتجعة…</p> : (
            <div className="space-y-2">
              <Button type="button" variant={fullSelected ? "secondary" : "outline"} aria-pressed={fullSelected}
                className={"min-h-12 w-full gap-2 border-2 font-bold " + (fullSelected ? "border-primary bg-primary/10 text-foreground" : "")}
                disabled={!hasReturnable || busy || loadFailed}
                onClick={() => setQuantities(fullSelected ? {} : fullQuantities)}>
                {fullSelected && <Check aria-hidden="true" className="size-4 text-primary" />}
                {prior.length > 0 ? "استرجاع كل المتبقي من الفاتورة" : "استرجاع الفاتورة كاملة"}
              </Button>
              <h3 className="font-semibold">أو اختر كمية المرتجع لكل سطر</h3>
              {invoice.lines.map(line => {
                const staffMeal = invoice.staff?.freeMeal?.lineId === line.id;
                const allowed = returnable(line);
                return (
                  <div key={line.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 rounded-lg border p-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{line.parentLineId ? "↳ " : ""}{line.name} · {line.variantLabel}</p>
                      <p className="text-xs text-muted-foreground">
                        المتبقي {allowed} من {line.quantity} · قيمة السطر الأصلية {formatPreviewAmount(line.grossHalalas)}
                      </p>
                      {staffMeal && <p className="text-xs font-medium text-primary">
                        {canReturnStaffMeal ? "وجبة موظف مجانية — مرتجعها بيرجّعله وجبة اليوم."
                          : "وجبة موظف مجانية — إلغاؤها للمدير بس."}
                      </p>}
                    </div>
                    <Input type="number" aria-label={"كمية مرتجع " + line.name}
                      min={0} max={allowed} step={1} inputMode="numeric"
                      className="min-h-12" disabled={allowed === 0 || busy}
                      value={quantities[line.id] ?? 0}
                      onChange={event => {
                        const n = Number(event.target.value);
                        setQuantities(old => ({ ...old,
                          [line.id]: Number.isSafeInteger(n) ? Math.max(0, Math.min(n, allowed)) : 0 }));
                      }} />
                  </div>
                );
              })}
            </div>
          )}
          <div role="group" aria-label="أسباب جاهزة" className="flex flex-wrap gap-2">
            {REFUND_REASONS.map(text => (
              <Button key={text} type="button" variant={reason === text ? "secondary" : "outline"}
                aria-pressed={reason === text} className="min-h-11" disabled={busy}
                onClick={() => setReason(text)}>{text}</Button>
            ))}
          </div>
          <label className="grid gap-2 text-sm font-medium">
            سبب المرتجع (إجباري)
            <Textarea aria-label="سبب المرتجع" rows={3} value={reason}
              disabled={busy} maxLength={500} onChange={e => setReason(e.target.value)}
              placeholder="سبب واضح لإرجاع الصنف" />
          </label>
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 font-semibold">طريقة رد المبلغ خارج POS</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([["cash", "كاش"], ["network", "شبكة"], ["external", "خارجي"]] as const)
                .map(([id, label]) => (
                  <Button type="button" key={id} aria-pressed={method === id}
                    className={"min-h-12 gap-1 border-2 " + (method === id
                      ? "border-primary bg-primary/10 font-bold text-foreground" : "border-border")}
                    variant={method === id ? "secondary" : "outline"}
                    disabled={busy} onClick={() => setMethod(id)}>
                    {method === id && <Check aria-hidden="true" className="size-4 text-primary" />}
                    {label}
                  </Button>
                ))}
            </div>
            {invoice.tender.method === "split" && (
              <p className="mt-2 text-xs text-muted-foreground">
                الفاتورة مدفوعة شبكة {formatPreviewAmount(invoice.tender.networkHalalas ?? 0)} وكاش {formatPreviewAmount(invoice.tender.cashHalalas ?? 0)} — اختار الطريقة اللي هترد بيها فعلًا.
              </p>
            )}
          </fieldset>
          <p className="text-xs text-muted-foreground">
            الضريبة والمبلغ المرتجع يحسبهما السيرفر من سطور الفاتورة الأصلية والكمية المتبقية.
            التأكيد يسجّل مستندًا فقط، ولا ينفذ أي تحويل أموال.
          </p>
        </section>
        <div role="status" className="shrink-0 rounded-lg border bg-muted p-3 text-sm" aria-label="إجمالي المرتجع شامل الضريبة">
          <span>مبلغ المرتجع شامل الضريبة قبل التأكيد: </span>
          <strong className="tabular-nums">{formatPreviewAmount(refundGrossHalalas)}</strong>
          <p className="mt-1 text-xs text-muted-foreground">القيمة تقديرية طبقًا للفاتورة والمرتجعات المحمّلة؛ السيرفر يعتمد المبلغ النهائي.</p>
        </div>
        {failed && <p role="alert" className="shrink-0 rounded-lg border p-2 text-sm text-destructive">{failed}</p>}
        <DialogFooter className="!static !mx-0 !mb-0 !shrink-0 !border-t !bg-popover !px-0 !pt-3 !pb-0">
          <Button type="button" variant="outline" className="min-h-12"
            disabled={busy} onClick={() => void closeSafely()}>إلغاء</Button>
          {unknown && <Button type="button" variant="outline" className="min-h-12"
            disabled={busy} onClick={() => {
              const pending = attempt.current ?? readPending();
              if (pending) void settlePending(pending);
            }}>إلغاء المحاولة</Button>}
          <Button type="button" className="min-h-12" disabled={!valid || busy}
            onClick={() => void submit()}>
            {busy ? "جار تسجيل المرتجع..." : unknown ? "إعادة المحاولة" : "تسجيل المرتجع"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
