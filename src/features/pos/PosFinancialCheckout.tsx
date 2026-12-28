import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { posCatalogKey } from "./catalogApi";
import { Banknote, Check, ChevronDown, CreditCard, Loader2, Split } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { parseApiError } from "@/lib/apiErrors";
import { formatPreviewAmount } from "./previewCatalog";
import { channelAccentStyle } from "./posSaleChannels";
import { parseHalalas } from "./posDiscountMath";
import {
  issuePosSale, abandonPosOperation, getPosOperation, getActivePosOperation, getPosSale,
  type PosFinanceQuote, type PosFinanceQuoteRequest, type PosInvoice, type PosSaleIntent,
} from "./financialApi";

export function PosFinancialCheckout({
  quote, request, channelName, documentType,
  externalOrderNumber, externalPaymentStatus, operatorId, onClose, onSale,
}: {
  quote: PosFinanceQuote;
  request: PosFinanceQuoteRequest;
  channelName: string;
  documentType?: string;
  externalOrderNumber: string;
  externalPaymentStatus: "paid" | "cash";
  operatorId?: string | null;
  onClose: () => void;
  onSale: (invoice: PosInvoice) => void;
}) {
  const queryClient = useQueryClient();
    // No default tender: the cashier must pick cash or network explicitly, and
  // cash has no pre-filled amount. A default is how a network sale ends up
  // recorded as cash.
  const [method, setMethod] = useState<"cash" | "network" | "split" | null>(null);
  const [receivedText, setReceivedText] = useState("");
  const [networkPartText, setNetworkPartText] = useState("");
  const [cashPartText, setCashPartText] = useState("");
  const [splitReceivedText, setSplitReceivedText] = useState("");
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [menuConflict, setMenuConflict] = useState(false);
  const inFlight = useRef(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const restaurant = request.channel === "restaurant";
  const isTaxInvoice = documentType === "SIMPLIFIED_TAX_INVOICE";
  const received = parseHalalas(receivedText);
  const allowedCash = received !== null && received >= quote.totals.grossHalalas;
  const networkPart = parseHalalas(networkPartText);
  const cashPart = parseHalalas(cashPartText);
  const splitComplete = networkPart !== null && cashPart !== null && networkPart > 0 && cashPart > 0
    && networkPart + cashPart === quote.totals.grossHalalas;
  // Left empty, the customer handed over exactly the cash part.
  const splitReceived = splitReceivedText.trim() === "" ? cashPart : parseHalalas(splitReceivedText);
  const allowedSplit = splitComplete && splitReceived !== null && splitReceived >= cashPart;
  // Only the free staff meal in the cart: nothing to collect, so no method to ask for.
  const nothingDue = restaurant && Boolean(request.staff) && quote.totals.grossHalalas === 0;
  const allowed = !busy && (!restaurant || nothingDue || method === "network"
    || (method === "cash" && allowedCash) || (method === "split" && allowedSplit));

  /** Typing either part fills in the other one with what remains. */
  function changePart(part: "network" | "cash", text: string) {
    const value = parseHalalas(text);
    const rest = value !== null && value > 0 && value < quote.totals.grossHalalas
      ? ((quote.totals.grossHalalas - value) / 100).toFixed(2) : "";
    setNetworkPartText(part === "network" ? text : rest);
    setCashPartText(part === "cash" ? text : rest);
    setSplitReceivedText("");
  }
  const storageKey = operatorId && /^[a-zA-Z0-9_-]{1,128}$/.test(operatorId)
    ? "basicdiet:pos:pending-sale:v1:" + operatorId : null;

  type Pending = { signature: string; key: string };
  function readPending(): Pending | null {
    if (!storageKey) return null;
    try {
      const item = sessionStorage.getItem(storageKey);
      if (!item || item.length > 20000) return null;
      const parsed: unknown = JSON.parse(item);
      if (!parsed || typeof parsed !== "object") return null;
      const value = parsed as { signature?: unknown; key?: unknown };
      if (typeof value.signature !== "string" || typeof value.key !== "string"
        || !/^[a-zA-Z0-9_-]{16,128}$/.test(value.key)) return null;
      // Never expire an unresolved server operation based on browser time alone.
      return { signature: value.signature, key: value.key };
    } catch { return null; }
  }
  function clearPending() {
    if (storageKey) {
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage blocked. */ }
    }
    attempt.current = null;
    setLocked(false);
  }
  async function settlePending(pending: Pending): Promise<"cleared" | "recovered" | "blocked"> {
    if (inFlight.current) return "blocked";
    inFlight.current = true;
    setBusy(true);
    setFailed(null);
    try {
      // GET is informational only: even an unseen (404) operation MUST be
      // tombstoned on the server before a new key can be used.
      const inspected = await getPosOperation(pending.key);
      if (inspected?.status === "rejected" || inspected?.status === "abandoned") {
        clearPending();
        return "cleared";
      }
      const settled = inspected?.status === "committed"
        ? inspected : await abandonPosOperation(pending.key, "sale");
      if (settled.status === "committed" && settled.resultId) {
        const invoice = await getPosSale(settled.resultId);
        clearPending();
        onSale(invoice);
        return "recovered";
      }
      if (settled.status === "abandoned" || settled.status === "rejected") {
        clearPending();
        return "cleared";
      }
      setFailed("البيع السابق لم يُحسم. اضغط «إلغاء المحاولة» قبل أي بيع جديد.");
      setLocked(true);
      return "blocked";
    } catch {
      setFailed("تعذر الاتصال للتأكد من العملية السابقة. لا تُصدر فاتورة أخرى. أعد المحاولة عند عودة الاتصال.");
      setLocked(true);
      return "blocked";
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function handleBack() {
    if (busy || inFlight.current) return;
    const pending = attempt.current ?? readPending();
    if (!pending) {
      if (menuConflict) void queryClient.invalidateQueries({ queryKey: posCatalogKey });
      onClose();
      return;
    }
    const outcome = await settlePending(pending);
    if (outcome === "cleared") onClose();
  }
  async function confirm() {
    if (!allowed || inFlight.current || menuConflict) return;
    if (restaurant && !nothingDue && method === null) return;
    const body: PosSaleIntent = restaurant ? {
      ...request,
      tender: nothingDue
        ? { method: "cash", receivedHalalas: 0 }
        : method === "cash"
        ? { method: "cash", receivedHalalas: received! }
        : method === "split"
          ? { method: "split", networkHalalas: networkPart!, receivedHalalas: splitReceived! }
        : { method: "network" },
    } : {
      ...request, externalOrderNumber: externalOrderNumber.trim(),
      appPaymentStatus: externalPaymentStatus,
    };
    const signature = JSON.stringify(body);
    const pending = attempt.current ?? readPending();
    if (pending && pending.signature !== signature) {
      const outcome = await settlePending(pending);
      if (outcome !== "cleared") return;
    }
    if (!pending || pending.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
      if (storageKey) {
        try { sessionStorage.setItem(storageKey, JSON.stringify({ ...attempt.current, at: Date.now() })); }
        catch { /* Private sessions still retain the in-memory key. */ }
      }
    } else attempt.current = pending;
    setLocked(true);
    inFlight.current = true;
    setBusy(true);
    setFailed(null);
    try {
      const invoice = await issuePosSale(body, attempt.current!.key);
      clearPending();
      onSale(invoice);
    } catch (cause) {
      const error = parseApiError(cause);
      if (error.code === "POS_OPERATION_PENDING") {
        // A different unresolved key may belong to this same cashier,
        // e.g. after a tab crash. Recover the REAL pending key first.
        try {
          const active = await getActivePosOperation("sale");
          if (active && attempt.current?.key !== active.key) {
            attempt.current = { signature: "", key: active.key };
            if (storageKey) {
              try { sessionStorage.setItem(storageKey,
                JSON.stringify({ ...attempt.current, at: Date.now() })); } catch { /* blocked */ }
            }
          }
        } catch { /* Preserve uncertainty until connectivity is restored. */ }
      }
      const final = error.status !== undefined && error.status >= 400 && error.status < 500
        && Boolean(error.code) && error.code !== "POS_OPERATION_PENDING";
      if (final) {
        clearPending();
        if (error.code === "POS_CATALOG_CONFLICT") {
          setMenuConflict(true);
          setFailed("المنيو اتحدّث — ارجع للسلة وأكد الأسعار الجديدة");
        } else {
          setFailed(error.message);
        }
      } else {
        setLocked(true);
        setFailed(error.code === "POS_OPERATION_PENDING"
          ? "عملية البيع السابقة قيد المعالجة. اضغط «إلغاء المحاولة» أو أعد المحاولة."
          : "نتيجة البيع غير مؤكدة. أعد المحاولة أو تحقق من العملية قبل تغيير السلة.");
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const due = quote.totals.grossHalalas;
  const quickCash = Array.from(new Set([
    due,
    Math.ceil(due / 500) * 500,
    Math.ceil(due / 1000) * 1000,
    ...[5000, 10000, 20000, 50000].filter((note) => note > due),
  ].filter((value) => value >= due))).sort((a, b) => a - b).slice(0, 5);
  const change = allowedCash ? received! - due : null;
  const confirmLabel = busy ? "جاري إصدار الفاتورة…" : locked
    ? "إعادة المحاولة"
    : nothingDue ? "تسجيل الوجبة المجانية"
    : !restaurant ? `سجّل الطلب على ${channelName}`
      : method === null ? "اختار كاش أو شبكة أولًا"
      : method === "cash" ? `تأكيد استلام الكاش · ${formatPreviewAmount(due)}`
        : method === "split" ? (splitComplete
          ? `تأكيد كاش + شبكة · ${formatPreviewAmount(due)}`
          : "اكتب مبلغ الشبكة أو الكاش")
        : `تأكيد الدفع بالشبكة · ${formatPreviewAmount(due)}`;

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) void handleBack(); }}>
      <DialogContent dir="rtl" className="flex max-h-[92dvh] w-[calc(100vw-2rem)] max-w-xl flex-col overflow-hidden text-right">
        <DialogHeader className="shrink-0">
          <DialogTitle className="text-xl">{isTaxInvoice ? "مراجعة الطلب وإصدار الفاتورة" : "مراجعة الطلب وتأكيد الفاتورة التجريبية"}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <b className="rounded bg-primary px-2 py-0.5 text-primary-foreground"
              style={request.channel === "restaurant" ? undefined : channelAccentStyle(request.channel)}>
              {channelName}</b>
            <span>{quote.lines.filter(line => !line.parentLineId).reduce((n, line) => n + line.quantity, 0)} صنف</span>
            {quote.staff && <span>· للموظف <b className="text-foreground">{quote.staff.name}</b></span>}
            {!restaurant && <span>· رقم الطلب: {externalOrderNumber || "غير محدد"}</span>}
          </DialogDescription>
        </DialogHeader>
        <form id="pos-pay-form" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain text-sm"
          onSubmit={event => { event.preventDefault(); void confirm(); }}>
          <p role="status" className="text-xs text-muted-foreground">
            {isTaxInvoice ? "فاتورة ضريبية مبسطة — يتم إصدارها برقم تسلسلي ورمز QR" : "فاتورة تجريبية — غير ضريبية — لا يوجد ربط بجهاز دفع أو Moyasar أو ZATCA."}
          </p>
          <div className="flex items-end justify-between rounded-xl bg-primary/10 p-4">
            <span className="text-base font-bold">المطلوب</span>
            <strong className="text-4xl leading-none font-extrabold tabular-nums">{formatPreviewAmount(due)}</strong>
          </div>
          {nothingDue ? (
            <p className="rounded-lg border bg-muted/50 p-3">
              وجبة {quote.staff?.name} المجانية النهارده. مفيش مبلغ يتحصّل.
            </p>
          ) : restaurant ? (
            <fieldset className="space-y-3">
              <legend className="mb-2 font-semibold">طريقة الدفع <span className="font-normal text-muted-foreground">— لازم تختار</span></legend>
              <span className="sr-only">{isTaxInvoice ? "وسيلة الدفع" : "وسيلة الدفع (تسجيل Staging فقط)"}</span>
              <div className="grid grid-cols-2 gap-2">
                {([["cash", "كاش", Banknote], ["network", "شبكة", CreditCard], ["split", "كاش + شبكة", Split]] as const).map(([id, label, Icon]) => (
                  <Button key={id} type="button" variant={method === id ? "secondary" : "outline"}
                    className={"h-14 gap-2 border-2 text-base " + (id === "split" ? "col-span-2 " : "") + (method === id
                      ? "border-primary bg-primary/10 font-bold text-foreground" : "border-border")}
                    aria-pressed={method === id} aria-label={label} disabled={busy || locked}
                    onClick={() => { setMethod(id); if (id === "network") window.setTimeout(() => confirmRef.current?.focus(), 0); }}>
                    {method === id ? <Check aria-hidden="true" className="size-5 text-primary" />
                      : <Icon aria-hidden="true" className="size-5" />}
                    {label}
                  </Button>
                ))}
              </div>
              {method === "cash" && (
                <div className="grid gap-2 rounded-xl border p-3">
                  <label className="grid gap-1 font-medium">المبلغ المستلم من العميل (ريال)
                    <Input type="text" inputMode="decimal" aria-label="المبلغ النقدي المستلم"
                      dir="ltr" autoFocus onFocus={event => event.currentTarget.select()}
                      className="h-14 text-center text-2xl font-bold tabular-nums" value={receivedText}
                      disabled={busy || locked} onChange={e => setReceivedText(e.target.value)} />
                  </label>
                  <div role="group" aria-label="مبالغ سريعة" className="flex flex-wrap gap-2">
                    {quickCash.map((value) => (
                      <Button key={value} type="button" variant="outline"
                        className={"min-h-12 flex-1 tabular-nums " + (received === value ? "border-primary bg-primary/10 font-bold" : "")}
                        disabled={busy || locked}
                        onClick={() => { setReceivedText((value / 100).toFixed(2)); confirmRef.current?.focus(); }}>
                        {value === due ? "المبلغ بالضبط" : (value / 100).toLocaleString("en-US")}
                      </Button>
                    ))}
                  </div>
                  {receivedText.trim() === "" ? (
                    <span className="text-muted-foreground">اكتب المبلغ اللي استلمته أو اختار مبلغ من فوق.</span>
                  ) : !allowedCash ? (
                    <span role="alert" className="text-destructive">
                      المبلغ المستلم أقل من المطلوب.
                    </span>
                  ) : (
                    <div className={"flex items-center justify-between rounded-lg p-3 " + (change! > 0 ? "bg-amber-100 text-amber-950 dark:bg-amber-900/40 dark:text-amber-50" : "bg-muted")}>
                      <span className="font-bold">الباقي للعميل</span>
                      <span className="text-2xl font-extrabold tabular-nums">{formatPreviewAmount(change!)}</span>
                    </div>
                  )}
                </div>
              )}
              {method === "split" && (
                <div className="grid gap-3 rounded-xl border p-3">
                  <div className="grid grid-cols-2 gap-2">
                    {([["network", "شبكة (ريال)", "المبلغ المدفوع بالشبكة", networkPartText],
                      ["cash", "كاش (ريال)", "المبلغ المدفوع كاش", cashPartText]] as const).map(([part, label, name, value]) => (
                      <label key={part} className="grid gap-1 font-medium">{label}
                        <Input type="text" inputMode="decimal" aria-label={name} dir="ltr"
                          autoFocus={part === "network"} onFocus={event => event.currentTarget.select()}
                          className="h-14 text-center text-2xl font-bold tabular-nums" value={value}
                          disabled={busy || locked} onChange={e => changePart(part, e.target.value)} />
                      </label>
                    ))}
                  </div>
                  {!splitComplete ? (
                    networkPartText.trim() === "" && cashPartText.trim() === "" ? (
                      <span className="text-muted-foreground">اكتب مبلغ واحد بس، والباقي بيتحسب لوحده.</span>
                    ) : (
                      <span role="alert" className="text-destructive">
                        اكتب مبلغ أكبر من صفر وأقل من {formatPreviewAmount(due)}.
                      </span>
                    )
                  ) : (
                    <>
                      <div className="grid grid-cols-2 items-end gap-2">
                        <label className="grid gap-1 font-medium">الكاش المستلم
                          <Input type="text" inputMode="decimal" aria-label="الكاش المستلم في الدفع المقسوم" dir="ltr"
                            className="h-14 text-center text-2xl font-bold tabular-nums" value={splitReceivedText}
                            placeholder={(cashPart / 100).toFixed(2)}
                            disabled={busy || locked} onChange={e => setSplitReceivedText(e.target.value)} />
                        </label>
                        <div className={"grid h-14 content-center rounded-lg px-3 " + (allowedSplit && splitReceived > cashPart
                          ? "bg-amber-100 text-amber-950 dark:bg-amber-900/40 dark:text-amber-50" : "bg-muted")}>
                          <span className="text-xs font-bold">الباقي للعميل</span>
                          <span className="text-xl leading-tight font-extrabold tabular-nums">
                            {allowedSplit ? formatPreviewAmount(splitReceived - cashPart) : "—"}
                          </span>
                        </div>
                      </div>
                      {allowedSplit ? (
                        <span className="text-xs text-muted-foreground">سيب «الكاش المستلم» فاضي لو العميل دفع المبلغ بالضبط.</span>
                      ) : (
                        <span role="alert" className="text-destructive">الكاش المستلم أقل من الجزء المطلوب كاش.</span>
                      )}
                    </>
                  )}
                </div>
              )}
            </fieldset>
          ) : (
            <p className="rounded-lg border bg-muted/50 p-3">
              يُسجل كمستحق على {channelName} — حالة الكاشير: {externalPaymentStatus === "paid" ? "مدفوع" : "كاش"}.
              لا يدخل درج المطعم.
            </p>
          )}
          <details className="group rounded-lg border">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-3 font-semibold">
              تفاصيل الفاتورة ({quote.lines.length} سطر)
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
            </summary>
            <section aria-label={isTaxInvoice ? "مراجعة الفاتورة النهائية" : "مراجعة الفاتورة النهائية التجريبية"}
              className="space-y-3 border-t p-3">
              <p className="text-xs text-muted-foreground">
                {isTaxInvoice ? `الأسعار والضريبة والخصومات من السيرفر، نسخة المنيو ${quote.revision}.` : `الأسعار الشاملة والضريبة والخصومات من سيرفر Staging، نسخة المنيو ${quote.revision}.`}
              </p>
              <table className="w-full table-fixed text-xs sm:text-sm">
                <thead><tr className="text-muted-foreground">
                  <th className="w-[46%] pb-1 text-right font-medium">الصنف</th>
                  <th className="w-[12%] pb-1 text-right font-medium">العدد</th>
                  <th className="w-[20%] pb-1 text-right font-medium">الخصم</th>
                  <th className="w-[22%] pb-1 text-right font-medium">الشامل</th>
                </tr></thead>
                <tbody>
                  {quote.lines.map(line => (
                    <tr key={line.id} className="border-t">
                      <td className="break-words py-1.5">{line.parentLineId ? "↳ " : ""}{line.name} · {line.variantLabel}</td>
                      <td className="py-1.5 tabular-nums">{line.quantity}</td>
                      <td className="py-1.5 tabular-nums">{formatPreviewAmount(line.lineDiscountHalalas + line.invoiceDiscountPartHalalas)}</td>
                      <td className="py-1.5 font-semibold tabular-nums">{formatPreviewAmount(line.grossHalalas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="grid gap-1 border-t pt-2 tabular-nums">
                <div className="flex justify-between"><dt>قبل الخصم</dt>
                  <dd>{formatPreviewAmount(quote.totals.beforeDiscountHalalas)}</dd></div>
                <div className="flex justify-between"><dt>الخصم</dt>
                  <dd>{formatPreviewAmount(quote.totals.totalDiscountHalalas)}</dd></div>
                <div className="flex justify-between"><dt>الصافي بدون الضريبة</dt>
                  <dd>{formatPreviewAmount(quote.totals.netHalalas)}</dd></div>
                <div className="flex justify-between"><dt>الضريبة المضمنة 15%</dt>
                  <dd>{formatPreviewAmount(quote.totals.vatHalalas)}</dd></div>
                <div className="flex justify-between font-bold">
                  <dt>المستحق شامل الضريبة</dt>
                  <dd>{formatPreviewAmount(quote.totals.grossHalalas)}</dd>
                </div>
              </dl>
            </section>
          </details>
        </form>
        {failed && <p role="alert" className="shrink-0 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{failed}</p>}
        <DialogFooter className="!static !mx-0 !mb-0 !shrink-0 !border-t !bg-popover !px-0 !pt-3 !pb-0 gap-2">
          <Button type="button" variant="outline" className="min-h-14"
            disabled={busy} onClick={() => void handleBack()}>رجوع للسلة</Button>
          {!menuConflict && locked && (
            <Button type="button" variant="outline" className="min-h-14" disabled={busy}
              onClick={() => {
                const current = attempt.current ?? readPending();
                if (current) void settlePending(current);
              }}>إلغاء المحاولة</Button>
          )}
          {!menuConflict && <Button ref={confirmRef} type="submit" form="pos-pay-form" className="min-h-14 flex-1 gap-2 text-base font-bold"
            disabled={!allowed}>
            {busy && <Loader2 aria-hidden="true" className="size-5 animate-spin" />}
            {confirmLabel}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
