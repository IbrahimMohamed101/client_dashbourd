import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, ClipboardCheck, ChevronDown, ChevronUp, FileCheck2, Globe, Info, Plus, Printer, RefreshCw, Save, Send, ShoppingBag, Store, Trash2, Wallet, CreditCard } from "lucide-react";

import api from "@/lib/apis";
import {
  buildReceiptHtml, sheetCountLines, sheetPaymentLines, sheetSalesLines,
  type ClosingReceipt,
} from "@/features/closing/closingReceipt";
import { useAuth } from "@/hooks/useAuth";
import { posChannelLabel } from "@/features/pos/posSaleChannels";
import { getTodayKSADate } from "@/utils/ksaDate";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_protected/daily-closing/")({
  component: DailyClosingPage,
});

type ClosingVersion = "LEGACY_V1" | "POS_V2";
type OtherChannel = { name: string; reference?: string; amountHalala: number };
type ClosingValues = {
  channels: { restaurantHalala?: number; hungerstationHalala?: number; keetaHalala?: number; other: OtherChannel[] };
  collections: { cashHalala: number; cardHalala: number };
  confirmedSubscriptionCount: number | null;
  discrepancyReason: string;
  notes: string;
};
type PaymentRow = {
  paymentId: string;
  subscriptionId: string | null;
  subscriptionStatus?: string;
  customerName?: string;
  amountHalala: number;
  method: string;
  paymentType?: string;
  paymentTypeLabelAr?: string;
  paymentStatus?: string;
  sourceChannel?: string;
  paidAt?: string;
  paidAtInferred?: boolean;
  reference?: string;
  reviewReasons?: string[];
};
type Automatic = {
  count: number;
  newSubscriptionsCount?: number;
  paymentCount?: number;
  renewalPaymentsCount?: number;
  distinctSubscriptionsCount?: number;
  orphanPaymentsCount?: number;
  reviewPaymentsCount?: number;
  issues?: { paymentId: string; reasons: string[] }[];
  amountHalala: number;
  grossCollectionsHalala?: number;
  accountingNetHalala?: number;
  refundsHalala?: number;
  refundCount?: number;
  cashHalala: number;
  cardHalala: number;
  moyasarHalala: number;
  unknownHalala: number;
  inferredPaymentDatesCount: number;
  rows: PaymentRow[];
};
type Summary = {
  restaurantHalala?: number;
  totalSalesHalala: number; appReceivablesHalala: number; localExpectedHalala: number;
  localRecordedHalala: number; localDifferenceHalala: number; overallDifferenceHalala: number;
  recordedPlusReceivablesHalala: number; subscriptionCountDifference: number;
};
type ChannelRow = {
  id: string; label?: string | null; invoiceCount: number; grossHalalas: number;
  refundCount: number; refundsHalalas: number; netHalalas: number;
};
type ServerExpectedTotals = {
  businessDate: string;
  pos: {
    invoiceCount: number;
    refundCount: number;
    grossHalalas: number;
    refundsHalalas: number;
    netHalalas: number;
    restaurantCashHalalas: number;
    restaurantNetworkHalalas: number;
    restaurantExternalRefundHalalas: number;
    appReceivableByChannelHalalas: Record<string, number>;
    appRefundCashHalalas?: number;
    appRefundNetworkHalalas?: number;
    channels?: ChannelRow[];
    staff?: { invoiceCount: number; paidHalalas: number; discountHalalas: number;
      mealCount: number; mealValueHalalas: number };
    unresolvedRefundInvoiceCount: number;
  };
  subscriptions: { paymentCount: number; cashHalalas: number; visaHalalas: number };
  online?: { provider: string; paymentCount: number; moyasarHalalas: number;
    byTypeHalalas: Record<string, number> };
  expected: {
    cashHalalas: number;
    networkHalalas: number;
    appReceivableHalalas: number;
    totalHalalas: number;
    // Gateway money of the day, and the day's full intake including it.
    moyasarHalalas?: number;
    grandTotalHalalas?: number;
  };
};
type Reconciliation = {
  countedCashHalala: number;
  countedNetworkHalala: number;
  expectedCashHalala: number;
  expectedNetworkHalala: number;
  expectedAppReceivableHalala: number;
  cashDifferenceHalala: number;
  networkDifferenceHalala: number;
  localDifferenceHalala: number;
};

type BusinessDayBounds = {
  businessDate: string; start: string; end: string; timezone: string; cutoff: string;
};

type ClosingView = ClosingValues & {
  businessDate: string; status: "new" | "draft" | "submitted" | "approved";
  closingVersion: ClosingVersion; calculationMode: string;
  // `system` means the midnight job produced it: no figure in it was typed.
  generatedBy?: "cashier" | "system"; automaticClosing?: boolean;
  requiresReason: boolean; reasonCodes: string[];
  automatic: Automatic; summary: Summary; expectedTotals: ServerExpectedTotals; reconciliation: Reconciliation;
  posActivation?: { available: boolean; canActivate?: boolean; code: string | null; message: string | null };
  posAfterClosing?: {
    invoiceCount: number; refundCount: number; netHalalas: number;
    subscriptionPaymentCount?: number; subscriptionHalalas?: number;
  } | null;
  businessDayBounds?: BusinessDayBounds;
  businessDayEnded?: boolean;
  currentBusinessDate?: string;
  manualChannelConflicts?: string[];
  submittedAt: string | null; approvedAt: string | null;
  history: { actor: string; action: string; reason: string; at: string }[];
  returnedSnapshots?: { actor: string; reason: string; at: string; snapshot: { closingVersion: ClosingVersion; expectedTotals: ServerExpectedTotals } }[];
};
type ClosingResponse = { status: boolean; data: ClosingView };
type BusinessDateResponse = { status: boolean; data: BusinessDayBounds };

type FormState = {
  restaurant: string; hungerstation: string; keeta: string;
  other: { name: string; reference: string; amount: string }[];
  cash: string; card: string;
  confirmedCount: string; discrepancyReason: string; notes: string;
};

const moneySar = (halala: number) =>
  new Intl.NumberFormat("ar-SA", { style: "currency", currency: "SAR", minimumFractionDigits: 2 }).format(halala / 100);
const plainSar = (halala: number) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(halala / 100);
const paidTime = (iso?: string) => {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime())
    ? new Intl.DateTimeFormat("ar-EG", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" }).format(at)
    : "الوقت غير مسجل";
};
const methodName = (method: string) =>
  method === "moyasar" ? "ميسر" : method === "cash" ? "كاش" : method === "card" ? "شبكة" : "غير محدد";
const inputSar = (halala: number) => (halala / 100).toFixed(2);
const toHalala = (value: string) => Math.round(Number(value) * 100);
const reasonMessages: Record<string, string> = {
  CASH_DIFFERENCE: "فرق بين الكاش المعدود وكاش النظام",
  NETWORK_DIFFERENCE: "فرق بين الشبكة المعدودة والشبكة المسجلة",
  SUBSCRIPTION_COUNT_DIFFERENCE: "عدد الاشتراكات المؤكد لا يطابق النظام",
  UNKNOWN_SUBSCRIPTION_HALALA: "مبالغ اشتراكات غير مصنفة",
  SUBSCRIPTION_PAYMENTS_REVIEW: "دفعات اشتراكات تحتاج المراجعة",
  SUBSCRIPTION_REFUNDS: "وجود مرتجعات اشتراكات",
  LEGACY_AMOUNT_DIFFERENCE: "فرق في مبالغ التقفيلة القديمة",
  LEGACY_RECONCILIATION_DIFFERENCE: "فرق تسوية التحصيل في التقفيلة القديمة",
  BUSINESS_DAY_NOT_ENDED: "يوم العمل لسه ما خلصش؛ أي بيع بعد كده مش هيدخل التقفيلة",
  MANUAL_CHANNEL_RECORDED_IN_POS: "قناة يدوية متسجلة أصلاً على الكاشير",
};
const closingReasonLabel = (code: string) =>
  reasonMessages[code] ?? "سبب مراجعة من السيرفر: " + code;
const riyadhClock = (iso?: string) => {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime())
    ? new Intl.DateTimeFormat("ar-EG", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" }).format(at)
    : "—";
};
const defaultForm: FormState = {
  restaurant: "0", hungerstation: "0", keeta: "0", other: [], cash: "0", card: "0",
  confirmedCount: "", discrepancyReason: "", notes: "",
};

function formFromView(view: ClosingView): FormState {
  return {
    restaurant: inputSar(view.channels.restaurantHalala ?? 0),
    hungerstation: inputSar(view.channels.hungerstationHalala ?? 0),
    keeta: inputSar(view.channels.keetaHalala ?? 0),
    other: view.channels.other.map((x) => ({ name: x.name, reference: x.reference ?? "", amount: inputSar(x.amountHalala) })),
    cash: inputSar(view.collections.cashHalala),
    card: inputSar(view.collections.cardHalala),
    confirmedCount: view.confirmedSubscriptionCount === null ? "" : String(view.confirmedSubscriptionCount),
    discrepancyReason: view.discrepancyReason, notes: view.notes,
  };
}
function parseForm(form: FormState, version: ClosingVersion): ClosingValues {
  const all = [form.restaurant, form.hungerstation, form.keeta, form.cash, form.card, ...form.other.map(x => x.amount)];
  if (all.some(v => !v.trim() || !/^\d+(?:\.\d{1,2})?$/.test(v) || !Number.isSafeInteger(toHalala(v)) || toHalala(v) > 1e12))
    throw new Error("يجب إدخال مبالغ صحيحة بالريال، بحد أقصى منزلتين عشريتين");
  if (form.other.some(x => !x.name.trim())) throw new Error("اكتب اسم التطبيق الإضافي");
  if (version === "POS_V2" && form.other.some(x => !x.reference.trim())) throw new Error("مرجع القناة الإضافية مطلوب");
  if (form.confirmedCount.trim() && (!/^\d+$/.test(form.confirmedCount) || !Number.isSafeInteger(Number(form.confirmedCount))))
    throw new Error("عدد الاشتراكات المؤكد يجب أن يكون رقمًا صحيحًا");
  return {
    channels: {
      ...(version === "LEGACY_V1" ? {
        restaurantHalala: toHalala(form.restaurant),
        hungerstationHalala: toHalala(form.hungerstation),
        keetaHalala: toHalala(form.keeta),
      } : {}),
      other: form.other.map(x => ({ name: x.name.trim(),
        ...(version === "POS_V2" ? { reference: x.reference.trim() } : {}),
        amountHalala: toHalala(x.amount) })),
    },
    collections: { cashHalala: toHalala(form.cash), cardHalala: toHalala(form.card) },
    confirmedSubscriptionCount: form.confirmedCount.trim() ? Number(form.confirmedCount) : null,
    discrepancyReason: form.discrepancyReason.trim(), notes: form.notes.trim(),
  };
}
// Same hidden-iframe print path the temporary-credentials sheet uses, so the
// receipt prints on its own and never drags the dashboard layout with it.
function openPrintFrame(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0";
  iframe.setAttribute("aria-hidden", "true");
  const removeFrame = () => window.setTimeout(() => iframe.remove(), 250);
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!doc || !frameWindow) {
    removeFrame();
    toast.error("تعذر بدء الطباعة من المتصفح.");
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  try {
    frameWindow.focus();
    frameWindow.print();
    frameWindow.addEventListener("afterprint", removeFrame, { once: true });
    window.setTimeout(removeFrame, 5000);
  } catch {
    removeFrame();
    toast.error("تعذر بدء الطباعة من المتصفح.");
  }
}

function formatError(error: unknown) {
  const e = error as { response?: { data?: { message?: string } }; message?: string };
  return e?.response?.data?.message || e?.message || "تعذر تنفيذ العملية";
}

function DailyClosingPage() {
  const { user } = useAuth();
  const canApprove = user?.role === "admin" || user?.role === "superadmin";
  // After midnight the Riyadh calendar date and the server's business date are
  // different days, and the browser's date opens an empty one. The server owns
  // the business date; the calendar date is only a fallback until it arrives.
  const businessDateQuery = useQuery({
    queryKey: ["daily-cash-closing-business-date"],
    queryFn: async () =>
      (await api.get<BusinessDateResponse>("/api/dashboard/daily-closings/current-business-date")).data.data,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 60_000,
  });
  const serverBusinessDate = businessDateQuery.data?.businessDate;
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const date = pickedDate ?? serverBusinessDate ?? getTodayKSADate();
  const [formDraft, setForm] = useState<FormState>(defaultForm);
  const [returnReason, setReturnReason] = useState("");
  const [cutoffDraft, setCutoffDraft] = useState("");
  const [edited, setEdited] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [countCorrectionChoice, setShowCountCorrection] = useState<boolean | null>(null);
  const [extraNotesChoice, setShowExtraNotes] = useState<boolean | null>(null);
  const queryClient = useQueryClient();
  const key = ["daily-cash-closing", date];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<ClosingResponse>(`/api/dashboard/daily-closings/${date}`)).data.data,
    refetchOnWindowFocus: false,
    retry: false,
    // Never fetch the browser's date first and then correct it: the cashier
    // would see an empty day and could save a closing against it.
    enabled: Boolean(pickedDate) || !businessDateQuery.isPending,
  });
  const view = query.data;
  const locked = view?.status === "submitted" || view?.status === "approved";
  const isPosV2 = view?.closingVersion === "POS_V2";
  // Once the day is computed from the cashier's invoices, the server owns every
  // figure and closes the day by itself at the cutoff. Nothing is typed in, so
  // the page shows the money and nothing else. LEGACY_V1 days keep the old form
  // because that is the only way their historical numbers were ever recorded.
  const serverOwned = isPosV2;
  const form = !edited && view ? formFromView(view) : formDraft;
  const showCountCorrection = countCorrectionChoice ?? (view?.confirmedSubscriptionCount != null);
  const showExtraNotes = extraNotesChoice ?? Boolean(view?.notes);
  useEffect(() => {
    if (!edited) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [edited]);
  const change = (key: keyof FormState, value: string) => {
    setEdited(true);
    setForm({ ...form, [key]: value });
  };
  const updateOther = (next: (current: FormState["other"]) => FormState["other"]) => {
    setEdited(true);
    setForm({ ...form, other: next(form.other) });
  };
  const changeDate = (nextDate: string) => {
    if (!nextDate || nextDate === date) return;
    if (edited && !window.confirm("فيه تعديلات لسه متحفظتش. عايز تغير التاريخ وتلغي التعديلات؟")) return;
    setEdited(false);
    setPickedDate(nextDate);
    setForm(defaultForm);
    setShowPayments(false);
    setShowCountCorrection(null);
    setShowExtraNotes(null);
  };
  const activate = useMutation({
    mutationFn: async () =>
      (await api.post<ClosingResponse>(`/api/dashboard/daily-closings/${date}/activate-pos`, {})).data.data,
    onSuccess: () => {
      // Every open day may have switched to cashier invoices, not only this one.
      setEdited(false);
      toast.success("اتفعّل التقفيل التلقائي من فواتير الكاشير");
      return queryClient.invalidateQueries({ queryKey: ["daily-cash-closing"] });
    },
    onError: (e) => toast.error(formatError(e)),
  });
  // The restaurant sells past midnight, so the end of the business day has to be
  // movable. The server only ever applies it from the next business date.
  const changeCutoff = useMutation({
    mutationFn: async (cutoff: string) => (await api.post<{
      status: boolean;
      data: { previousCutoff: string; newCutoff: string; effectiveFrom: string };
    }>("/api/dashboard/daily-closings/business-day-cutoff", { cutoff })).data.data,
    onSuccess: (result) => {
      toast.success(`نهاية يوم العمل بقت ${result.newCutoff} ابتداءً من ${result.effectiveFrom}`);
      return queryClient.invalidateQueries({ queryKey: ["daily-cash-closing"] })
        .then(() => queryClient.invalidateQueries({ queryKey: ["daily-cash-closing-business-date"] }));
    },
    onError: (e) => toast.error(formatError(e)),
  });
  // Closes a day the scheduler could not close at the time — the server was
  // down, or POS_V2 was activated after the day had already ended. Same
  // calculation, so the result is identical to a scheduled closing.
  const autoClose = useMutation({
    mutationFn: async () => (await api.post<ClosingResponse>(
      `/api/dashboard/daily-closings/${date}/auto-close`, {})).data.data,
    onSuccess: (value) => {
      queryClient.setQueryData(key, value);
      setEdited(false);
      toast.success("اتقفل اليوم من فواتير الكاشير والمدفوعات");
    },
    onError: (e) => toast.error(formatError(e)),
  });
  // The day sheet is read from the server rather than rebuilt here, so what is
  // on screen and what comes out of the printer are the same figures from the
  // same calculation — including the VAT split, which only the server derives.
  const sheetQuery = useQuery({
    queryKey: ["daily-cash-closing-receipt", date],
    queryFn: async () => (await api.get<{ status: boolean; data: ClosingReceipt }>(
      `/api/dashboard/daily-closings/${date}/receipt`)).data.data,
    enabled: Boolean(view) && serverOwned,
  });
  const sheet = sheetQuery.data?.sheet;
  // Printing fetches the sheet fresh instead of reusing the page state, so a
  // locked closing always prints its own frozen snapshot.
  const printReceipt = useMutation({
    mutationFn: async () => (await api.get<{ status: boolean; data: ClosingReceipt }>(
      `/api/dashboard/daily-closings/${date}/receipt`)).data.data,
    onSuccess: (receipt) => openPrintFrame(buildReceiptHtml(receipt)),
    onError: (e) => toast.error(formatError(e)),
  });
  const action = useMutation({
    mutationFn: async (kind: "save" | "submit" | "approve" | "return") => {
      if (kind === "save" || kind === "submit") {
        const saved = (await api.put<ClosingResponse>(`/api/dashboard/daily-closings/${date}`, parseForm(form, view?.closingVersion ?? "LEGACY_V1"))).data.data;
        if (kind === "save") return saved;
      }
      return (await api.post<ClosingResponse>(`/api/dashboard/daily-closings/${date}/${kind}`,
        kind === "return" ? { reason: returnReason } : {})).data.data;
    },
    onSuccess: (value, kind) => {
      queryClient.setQueryData(key, value);
      setEdited(false);
      setShowCountCorrection(null);
      setShowExtraNotes(null);
      setReturnReason("");
      toast.success({ save: "تم حفظ المسودة", submit: "تم إرسال التقفيلة للمراجعة", approve: "تم اعتماد التقفيلة", return: "تمت إعادة التقفيلة للتعديل" }[kind]);
    },
    onError: (e) => toast.error(formatError(e)),
  });

  const automatic = view?.automatic;
  const asHalala = (value: string) => Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : 0;
  // Manual channel inputs remain part of the existing PUT payload only.
  // They must never determine the expected cash/network or reconciliation.
  const manualRestaurant = isPosV2 ? 0 : asHalala(form.restaurant);
  const manualApps = (isPosV2 ? 0 : asHalala(form.hungerstation) + asHalala(form.keeta)) +
    form.other.reduce((sum, channel) => sum + asHalala(channel.amount), 0);
  const manualChannelSales = manualRestaurant + manualApps;
  const countedCash = asHalala(form.cash);
  const countedNetwork = asHalala(form.card);
  const collected = countedCash + countedNetwork;
  const totals = view?.expectedTotals;
  // Historical LEGACY reports are authoritative without POS-specific fields.
  const hasServerTotals = isPosV2
    ? Boolean(totals?.expected && totals?.pos && totals?.subscriptions)
    : Boolean(view?.summary);
  const pos = totals?.pos;
  const subscriptionTotals = totals?.subscriptions;
  const expectedCash = totals?.expected.cashHalalas ?? 0;
  const expectedNetwork = totals?.expected.networkHalalas ?? 0;
  const expectedApps = isPosV2 ? (totals?.expected.appReceivableHalalas ?? 0) : (view?.summary?.appReceivablesHalala ?? 0);
  const expectedTotal = isPosV2 ? (totals?.expected.totalHalalas ?? 0) : (view?.summary?.totalSalesHalala ?? 0);
  // Gateway money never reaches the drawer or the terminal, so it is reported
  // on its own line — but it is money that arrived, so the day's total has it.
  const moyasarTotal = totals?.expected.moyasarHalalas
    ?? totals?.online?.moyasarHalalas ?? automatic?.moyasarHalala ?? 0;
  const grandTotal = totals?.expected.grandTotalHalalas ?? expectedTotal + moyasarTotal;
  // Money actually in hand or on its way to the bank; app receivables are not.
  const collectedTotal = expectedCash + expectedNetwork + moyasarTotal;
  const subscriptionCash = isPosV2 ? (subscriptionTotals?.cashHalalas ?? 0) : (automatic?.cashHalala ?? 0);
  const subscriptionNetwork = isPosV2 ? (subscriptionTotals?.visaHalalas ?? 0) : (automatic?.cardHalala ?? 0);
  const subscriptionCollections = subscriptionCash + subscriptionNetwork;
  // Reconciliation from GET is authoritative for persisted values. When the
  // user edits the counted inputs, apply its exact difference formula live.
  const cashDifference = edited
    ? countedCash - expectedCash
    : view?.reconciliation?.cashDifferenceHalala ?? countedCash - expectedCash;
  const networkDifference = edited
    ? countedNetwork - expectedNetwork
    : view?.reconciliation?.networkDifferenceHalala ?? countedNetwork - expectedNetwork;
  const difference = isPosV2 ? cashDifference + networkDifference : (view?.summary?.overallDifferenceHalala ?? 0);
  // Preserve external-refund adjustments already included in expected.totalHalalas.
  const reconciledTotal = expectedTotal + difference;
  const channelRows = pos?.channels ?? [];
  const channelName = (id: string) => {
    const label = channelRows.find(row => row.id === id)?.label;
    return posChannelLabel(id, label ? [{ id, label }] : undefined);
  };
  const appRefundsFromTill = (pos?.appRefundCashHalalas ?? 0) + (pos?.appRefundNetworkHalalas ?? 0);
  const appChannels = Object.entries(pos?.appReceivableByChannelHalalas ?? {})
    .sort(([left], [right]) => left.localeCompare(right, "ar"));
  const count = form.confirmedCount.trim() ? Number(form.confirmedCount) : automatic?.count ?? 0;
  const countDiff = count - (automatic?.count ?? 0);
  const bounds = view?.businessDayBounds ?? (date === serverBusinessDate ? businessDateQuery.data : undefined);
  const businessDayEnded = view?.businessDayEnded ?? true;
  const manualConflicts = view?.manualChannelConflicts ?? [];
  const status = view?.status || "new";
  const statusLabels = { new: "لم تُحفظ", draft: "مسودة محفوظة", submitted: "بانتظار اعتماد المدير", approved: "معتمدة" };
  // The mandatory-reason decision belongs exclusively to the backend.
  const reviewNeeded = !hasServerTotals || (view?.requiresReason ?? false);
  const reasonCodes = view?.reasonCodes ?? [];
  const differenceLabel = !hasServerTotals ? "الإجماليات غير متاحة" :
    difference === 0 ? (reviewNeeded ? "توجد ملاحظات للمراجعة" : "المبالغ متطابقة") :
    difference < 0 ? "يوجد عجز" : "يوجد زيادة";
  const canEdit = !locked && !action.isPending;

  const amountField = (label: string, id: "restaurant" | "hungerstation" | "keeta" | "cash" | "card", hint?: string) => (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm font-medium">{label}</Label>
      <div className="relative">
        <Input id={id} dir="ltr" inputMode="decimal" type="number" min="0" step="0.01"
          onFocus={e => e.currentTarget.select()} disabled={!canEdit} value={form[id]}
          onChange={e => change(id, e.target.value)}
          className="h-12 rounded-xl border-border/70 bg-background ps-4 pe-14 text-left text-lg font-semibold tabular-nums shadow-none focus-visible:ring-2" />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">ر.س</span>
      </div>
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
  const errorNotice = (message: string) => (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{message}</div>
  );


  return (
    <div dir="rtl" className="mx-auto w-full max-w-5xl space-y-5 px-3 pb-32 pt-2 text-right sm:px-5 md:space-y-6 md:px-7">
      <header className="overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-l from-primary/10 via-background to-background p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ClipboardCheck className="size-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">بيسك دايت / حسابات المطعم</p>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">تقفيلة اليوم</h1>
              <Badge variant="outline">{isPosV2 ? "تلقائي من فواتير الكاشير" : "إدخال يدوي"}</Badge>
              <p className="max-w-lg text-sm leading-6 text-muted-foreground">{serverOwned ? "كل فلوس اليوم بتتحسب لوحدها من فواتير الكاشير والمدفوعات، والتقفيلة بتتعمل مع نهاية يوم العمل. مفيش أي خانة بتتكتب بالإيد." : "سجّل مبيعات كل مصدر، ثم طابق الكاش والشبكة مع إجمالي اليوم."}</p>
            </div>
          </div>
          <Badge variant="outline" className="h-8 rounded-full bg-background px-3 text-xs font-medium">
            {status === "approved" && <CheckCircle2 className="ms-1 size-3.5 text-emerald-600" aria-hidden="true" />}
            {statusLabels[status]}
          </Badge>
        </div>
        <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-border/50 pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="business-date" className="text-xs text-muted-foreground">تاريخ يوم العمل — السعودية</Label>
            <Input id="business-date" dir="ltr" type="date" className="h-11 w-44 rounded-xl bg-background" value={date}
              disabled={action.isPending} onChange={e => changeDate(e.target.value)} />
          </div>
          <Button variant="outline" className="h-11 rounded-xl bg-background" disabled={query.isFetching || action.isPending}
            onClick={() => query.refetch()}>
            <RefreshCw className={query.isFetching ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
            تحديث البيانات
          </Button>
          {!serverOwned && view && <Button variant="outline" className="h-11 rounded-xl bg-background"
            disabled={printReceipt.isPending} onClick={() => printReceipt.mutate()}>
            <Printer className="size-4" aria-hidden="true" />
            {printReceipt.isPending ? "جارٍ التجهيز..." : "اطبع فاتورة التقفيلة"}
          </Button>}
          {edited && <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">تعديلات غير محفوظة</span>}
          {serverBusinessDate && date !== serverBusinessDate && <Button variant="ghost" className="h-11 rounded-xl text-xs"
            disabled={action.isPending} onClick={() => changeDate(serverBusinessDate)}>
            ارجع ليوم العمل الحالي (<bdi>{serverBusinessDate}</bdi>)
          </Button>}
        </div>
        {bounds && <p className="mt-3 text-xs leading-6 text-muted-foreground">
          يوم العمل ده بيبدأ <bdi>{riyadhClock(bounds.start)}</bdi> وبيخلص <bdi>{riyadhClock(bounds.end)}</bdi>
          {" "}(بتوقيت السعودية، نهاية اليوم <bdi>{bounds.cutoff}</bdi>).
          {serverBusinessDate && <> يوم العمل الحالي على السيرفر: <bdi>{serverBusinessDate}</bdi>.</>}
        </p>}
        {canApprove && <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-border/50 pt-3">
          <div className="space-y-1.5">
            <Label htmlFor="business-cutoff" className="text-xs text-muted-foreground">نهاية يوم العمل (المدير فقط)</Label>
            <Input id="business-cutoff" dir="ltr" type="time" step={60} className="h-10 w-32 rounded-xl bg-background"
              disabled={changeCutoff.isPending} defaultValue={bounds?.cutoff ?? "00:00"}
              onBlur={e => setCutoffDraft(e.target.value)} onChange={e => setCutoffDraft(e.target.value)} />
          </div>
          <Button variant="outline" className="h-10 rounded-xl bg-background"
            disabled={changeCutoff.isPending || !cutoffDraft || cutoffDraft === bounds?.cutoff}
            onClick={() => {
              if (window.confirm(`تغيير نهاية يوم العمل لـ ${cutoffDraft}؟ هيبدأ من يوم العمل اللي بعد كده، والأيام اللي فاتت مش هتتغير.`)) {
                changeCutoff.mutate(cutoffDraft);
              }
            }}>
            {changeCutoff.isPending ? "جارٍ الحفظ..." : "تغيير نهاية اليوم"}
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            لو المطعم بيبيع لحد الفجر، خلّي نهاية اليوم بعد آخر بيعة (مثلاً 06:00) علشان الليلة كلها تتحسب على يوم واحد.
          </p>
        </div>}
      </header>

      {query.isLoading
        ? <div className="rounded-2xl border bg-card p-8 text-center text-muted-foreground" role="status">جاري تحميل تقفيلة اليوم...</div>
        : query.isError
          ? errorNotice(formatError(query.error))
          : view ? (
            <>
              {isPosV2 && !hasServerTotals && errorNotice("لم تصل إجماليات expectedTotals من السيرفر. حدّث البيانات قبل إرسال التقفيلة؛ لن نستخدم الحساب المحلي كبديل.")}
              {view.posActivation?.available && <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="space-y-1">
                  <p className="font-semibold">خلّي مبيعات القنوات تيجي لوحدها من الكاشير</p>
                  <p className="text-sm leading-6 text-muted-foreground">من يوم <bdi>{date}</bdi> وبعده، المطعم وكل التطبيقات هيتحسبوا من الفواتير بدل الكتابة. الأيام اللي قبله مش هتتغير، ومفيش رجوع للطريقة اليدوية بعد التفعيل.</p>
                </div>
                <Button className="h-11 shrink-0 rounded-xl" disabled={activate.isPending || action.isPending}
                  onClick={() => {
                    if (window.confirm(`تشغيل التقفيل التلقائي من يوم ${date}؟ مش هينفع يرجع يدوي بعد كده.`)) activate.mutate();
                  }}>
                  {activate.isPending ? "جارٍ التفعيل..." : "تفعيل التقفيل التلقائي"}
                </Button>
              </div>}
              {view.posActivation && !view.posActivation.available && <div role="alert" className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                <p className="font-semibold">التقفيل التلقائي مش متفعّل؛ فلوس الكاشير مش داخلة في حساب التقفيلة دي.</p>
                {view.posActivation.message && <p>مينفعش يتفعّل من اليوم ده: {view.posActivation.message}</p>}
                {!view.posActivation.canActivate && <p>المدير لازم يفعّله من صفحة التقفيلة على يوم لسه مفيهوش تقفيلة محفوظة.</p>}
              </div>}
              {!businessDayEnded && <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>يوم العمل ده لسه مخلصش{bounds ? <> (بيخلص <bdi>{riyadhClock(bounds.end)}</bdi>)</> : null}. أي بيع بعد ما تبعت التقفيلة مش هيدخل فيها؛ استنى لحد ما اليوم يخلص، أو اكتب سبب الإرسال بدري.</span>
              </div>}
              {manualConflicts.length > 0 && errorNotice(`«${manualConflicts.join("، ")}» متسجلة أصلاً على الكاشير ومحسوبة من فواتيرها؛ امسحها من القنوات اليدوية قبل الإرسال.`)}
              {view.posAfterClosing && <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>بعد إرسال التقفيلة اتسجّل على نفس اليوم {view.posAfterClosing.invoiceCount} فاتورة و{view.posAfterClosing.refundCount} مرتجع بصافي <bdi>{moneySar(view.posAfterClosing.netHalalas)}</bdi>، ومش محسوبين هنا.
                {(view.posAfterClosing.subscriptionPaymentCount ?? 0) !== 0 || (view.posAfterClosing.subscriptionHalalas ?? 0) !== 0
                  ? <> كمان {view.posAfterClosing.subscriptionPaymentCount ?? 0} دفعة اشتراك بمبلغ <bdi>{moneySar(view.posAfterClosing.subscriptionHalalas ?? 0)}</bdi>.</>
                  : null}
                {status === "submitted" ? " رجّع التقفيلة للتعديل وابعتها تاني علشان يدخلوا." : ""}</span>
              </div>}
              {serverOwned && <section aria-label="فلوس اليوم" className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-muted-foreground">كل اللي دخل النهارده</p>
                    <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl" dir="ltr">
                      {hasServerTotals ? moneySar(grandTotal) : "—"}
                    </p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      كاش + شبكة + ميسر + مستحقات التطبيقات. كله محسوب من فواتير الكاشير والمدفوعات المسجلة.
                    </p>
                  </div>
                  <Button variant="outline" className="h-11 shrink-0 rounded-xl"
                    disabled={printReceipt.isPending || !hasServerTotals}
                    onClick={() => printReceipt.mutate()}>
                    <Printer className="size-4" aria-hidden="true" />
                    {printReceipt.isPending ? "جارٍ التجهيز..." : "اطبع فاتورة التقفيلة"}
                  </Button>
                </div>
                {/* The same sheet that comes out of the printer, in the same
                    order, read from the same server calculation. */}
                {sheet
                  ? <div className="mt-5 grid gap-4 border-t pt-4 lg:grid-cols-2">
                    <table aria-label="المبيعات والاشتراكات" className="w-full text-sm">
                      <tbody>
                        {sheetSalesLines(sheet).map((line, index) => <tr key={`${line.label}-${index}`}
                          className={line.emphasis ? "border-t-2 border-foreground font-bold" : "border-t border-border/50"}>
                          <th scope="row" className="py-2 text-start font-medium">{line.label}</th>
                          <td className="py-2 text-end tabular-nums"><bdi>{moneySar(line.halala ?? 0)}</bdi></td>
                        </tr>)}
                        {sheetCountLines(sheet).map(line => <tr key={line.label} className="border-t border-border/50">
                          <th scope="row" className="py-2 text-start font-medium">{line.label}</th>
                          <td className="py-2 text-end tabular-nums"><bdi>{line.count}</bdi></td>
                        </tr>)}
                      </tbody>
                    </table>
                    <table aria-label="المدفوعات" className="w-full text-sm">
                      <tbody>
                        <tr><th scope="row" colSpan={2} className="pb-1 text-start text-xs font-semibold text-muted-foreground">المدفوعات</th></tr>
                        {sheetPaymentLines(sheet).map(line => <tr key={line.label}
                          className={line.emphasis ? "border-t-2 border-foreground font-bold" : "border-t border-border/50"}>
                          <th scope="row" className="py-2 text-start font-medium">{line.label}</th>
                          <td className="py-2 text-end tabular-nums"><bdi>{moneySar(line.halala ?? 0)}</bdi></td>
                        </tr>)}
                      </tbody>
                    </table>
                  </div>
                  : <p className="mt-5 border-t pt-4 text-sm text-muted-foreground" role="status">
                    {sheetQuery.isError ? formatError(sheetQuery.error) : "جاري تحميل تفاصيل اليوم..."}
                  </p>}
                {sheet && sheet.balanceHalala !== 0 && <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
                  فيه فرق <bdi>{moneySar(sheet.balanceHalala)}</bdi> مش مفسّر بين إجمالي المبيعات والاشتراكات وبين المدفوعات. راجع التقفيلة قبل الاعتماد.
                </p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-4 py-3 text-sm">
                  <span className="font-medium">الفلوس اللي في إيدك فعلًا (كاش + شبكة + ميسر)</span>
                  <strong dir="ltr" className="text-lg tabular-nums">{hasServerTotals ? moneySar(collectedTotal) : "—"}</strong>
                </div>
                <p className="mt-2 flex items-start gap-2 text-xs leading-6 text-muted-foreground">
                  <Globe className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
                  القيمة المضافة 15% محسوبة جوه السعر مش مضافة عليه. ميسر بيروح حساب البنك من البوابة
                  على طول، فمش موجود في الدرج ولا على الجهاز. ومستحقات التطبيقات لسه متحصّلتش.
                </p>
              </section>}

              <section aria-label="ملخص التقفيلة" className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-muted-foreground">الإجمالي المتوقع من النظام</p>
                    <p className="text-3xl font-bold tracking-tight tabular-nums sm:text-4xl" dir="ltr">{hasServerTotals ? moneySar(expectedTotal) : "—"}</p>
                    <p className="text-xs leading-5 text-muted-foreground">كاش + شبكة + مستحقات التطبيقات بعد التسويات، دون تحصيل ميسر الخارجي</p>
                  </div>
                  <div className={!reviewNeeded
                    ? "rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
                    : "rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"}>
                    <p className="flex items-center gap-2 text-xs font-semibold">
                      {!reviewNeeded ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
                      {differenceLabel}
                    </p>
                    <p dir="ltr" className="mt-1 text-xl font-bold tabular-nums">{hasServerTotals ? moneySar(difference) : "—"}</p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2 border-t pt-4 sm:grid-cols-4">
                  <Value label={isPosV2 ? "مبيعات الكاشير (صافي)" : "مبيعات المطعم"} value={hasServerTotals ? moneySar(isPosV2 ? (pos?.netHalalas ?? 0) : (view?.summary?.restaurantHalala ?? 0)) : "—"} />
                  <Value label="تحصيل الاشتراكات (كاش + شبكة)" value={hasServerTotals ? moneySar(subscriptionCollections) : "—"} />
                  <Value label="المعدود كاش + شبكة" value={moneySar(collected)} />
                  <Value label="مستحقات التطبيقات" value={hasServerTotals ? moneySar(expectedApps) : "—"} />
                </div>
              </section>

              <section id="closing-sales" aria-labelledby="closing-sales-title" className="scroll-mt-5">
                <Card className="gap-0 overflow-hidden rounded-2xl border-border/70 shadow-sm">
                  <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Store className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <CardTitle id="closing-sales-title" className="text-base sm:text-lg">1. المبيعات</CardTitle>
                        <p className="mt-1 text-xs text-muted-foreground">{isPosV2 ? "فواتير الكاشير ومرتجعاته محسوبة من السيرفر." : "مبيعات القنوات اليدوية محفوظة بمنطق التقفيلة القديمة."}</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5 px-4 py-5 sm:px-6">
                    {isPosV2 && <div aria-label="مبيعات POS المحسوبة من النظام" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Value label="عدد فواتير الكاشير" value={hasServerTotals ? String(pos?.invoiceCount ?? 0) : "—"} />
                      <Value label="إجمالي فواتير الكاشير" value={hasServerTotals ? moneySar(pos?.grossHalalas ?? 0) : "—"} />
                      <Value label="المرتجعات (عدد / مبلغ)" value={hasServerTotals ? `${pos?.refundCount ?? 0} / ${moneySar(pos?.refundsHalalas ?? 0)}` : "—"} />
                      <Value label="صافي مبيعات الكاشير" value={hasServerTotals ? moneySar(pos?.netHalalas ?? 0) : "—"} />
                    </div>}
                    {channelRows.length > 0 && <div className="overflow-x-auto rounded-2xl border border-border/70">
                      <table aria-label="مبيعات كل قناة من الكاشير" className="w-full text-sm">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                          <tr>{["القناة", "الفواتير", "المبيعات", "المرتجع", "الصافي"].map(title =>
                            <th key={title} scope="col" className="px-2 py-2 text-start font-medium sm:px-4">{title}</th>)}</tr>
                        </thead>
                        <tbody>{channelRows.map(row => <tr key={row.id} className="border-t tabular-nums">
                          <th scope="row" className="px-2 py-3 text-start font-semibold sm:px-4">{channelName(row.id)}</th>
                          <td className="px-2 py-3 sm:px-4">{row.invoiceCount}</td>
                          <td className="px-2 py-3 sm:px-4"><bdi>{plainSar(row.grossHalalas)}</bdi></td>
                          <td className="px-2 py-3 sm:px-4"><bdi>{plainSar(row.refundsHalalas)}</bdi></td>
                          <td className="px-2 py-3 font-bold sm:px-4"><bdi>{plainSar(row.netHalalas)}</bdi></td>
                        </tr>)}</tbody>
                      </table>
                      {!isPosV2 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">للمراجعة فقط: المسجّل على الكاشير، ومش داخل في حساب التقفيلة اليدوية.</p>}
                    </div>}
                    {pos?.staff && <section aria-label="موظفو المطعم" className="space-y-3 rounded-2xl border border-border/70 p-4">
                      <h3 className="text-sm font-semibold">موظفو المطعم</h3>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Value label="وجبات مجانية" value={String(pos.staff.mealCount)} />
                        <Value label="قيمتها بالمنيو" value={moneySar(pos.staff.mealValueHalalas)} />
                        <Value label="خصم الموظفين" value={moneySar(pos.staff.discountHalalas)} />
                        <Value label="دفعوه فعلًا" value={moneySar(pos.staff.paidHalalas)} />
                      </div>
                      <p className="text-xs text-muted-foreground">اللي دفعوه داخل في مبيعات المطعم. الوجبات المجانية والخصم للمعلومة بس، ومش بيعملوا عجز.</p>
                    </section>}
                    {isPosV2 && <div aria-label="مستحقات التطبيقات من POS" className="space-y-3 rounded-2xl border border-border/70 p-4">
                      <h3 className="text-sm font-semibold">مستحقات كل تطبيق — من فواتير الكاشير</h3>
                      {appChannels.length ? appChannels.map(([channel, amount]) =>
                        <div key={channel} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>{channelName(channel)}</span>
                          <strong dir="ltr" className="tabular-nums">{moneySar(amount)}</strong>
                        </div>) : <p className="text-xs text-muted-foreground">لا توجد مستحقات تطبيقات مسجلة لهذا اليوم.</p>}
                      {appRefundsFromTill > 0 && <p className="text-xs text-muted-foreground">
                        فيه مرتجعات تطبيقات اتدفعت من عندك: كاش <bdi>{moneySar(pos?.appRefundCashHalalas ?? 0)}</bdi> وشبكة <bdi>{moneySar(pos?.appRefundNetworkHalalas ?? 0)}</bdi>. اتخصمت من الكاش والشبكة المتوقعين، مش من مستحق التطبيق.
                      </p>}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm font-semibold">
                        <span>إجمالي مستحقات التطبيقات</span>
                        <strong dir="ltr" className="tabular-nums">{hasServerTotals ? moneySar(expectedApps) : "—"}</strong>
                      </div>
                    </div>}
                    {!serverOwned && <><div className="space-y-2 border-t pt-4">
                      <h3 className="text-sm font-semibold">{isPosV2 ? "قنوات مش بتتسجل على الكاشير" : "البيانات اليدوية للقنوات"}</h3>
                      <p className="text-xs text-muted-foreground">{isPosV2 ? "القنوات الأخرى تُضاف للمستحقات فقط عند الحفظ، ولا تُضاف للكاش أو الشبكة." : "التقفيلة دي بتتحسب من الأرقام اللي بتكتبها هنا."}</p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {!isPosV2 && <>
<div className="rounded-2xl border border-primary/20 bg-primary/[0.035] p-4">
                        {amountField("مبيعات المطعم — يدوي", "restaurant", "بيان مستقل للمراجعة، وليس مصدر التحصيل المتوقع.")}
                      </div>
                      <div className="rounded-2xl border border-border/70 p-4">
                        {amountField("مبيعات هنجرستيشن — يدوي", "hungerstation")}
                      </div>
                      <div className="rounded-2xl border border-border/70 p-4">
                        {amountField("مبيعات كيتا — يدوي", "keeta")}
                      </div>
                      </>}
{form.other.map((app, index) => (
                        <div key={index} className="rounded-2xl border border-border/70 p-4">
                          <div className="mb-3 flex items-center justify-between gap-2">
                            <Label htmlFor={"extra-name-" + index}>اسم التطبيق الإضافي</Label>
                            {canEdit && <Button variant="ghost" size="icon" type="button" aria-label="حذف التطبيق"
                              onClick={() => updateOther(items => items.filter((_, i) => i !== index))}>
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>}
                          </div>
                          <Input id={"extra-name-" + index} className="mb-3 h-11 rounded-xl" value={app.name}
                            placeholder="مثال: تطبيق توصيل" disabled={!canEdit}
                            onChange={e => updateOther(items => items.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} />
                          {isPosV2 && <>
                            <Label htmlFor={"extra-reference-" + index} className="mb-2 block">مرجع القناة الأخرى</Label>
                            <Input id={"extra-reference-" + index} aria-label={"مرجع القناة " + (index + 1)}
                              value={app.reference} className="mb-3 h-11 rounded-xl" disabled={!canEdit}
                              placeholder="مرجع فريد" onChange={e => updateOther(items => items.map((item, i) => i === index
                                ? { ...item, reference: e.target.value } : item))} />
                          </>}
                          <Label htmlFor={"extra-amount-" + index} className="mb-2 block">إجمالي المبيعات (ر.س)</Label>
                          <Input id={"extra-amount-" + index} type="number" min="0" step="0.01" dir="ltr"
                            className="h-12 rounded-xl text-left text-lg font-semibold tabular-nums"
                            disabled={!canEdit} value={app.amount} onFocus={e => e.currentTarget.select()}
                            onChange={e => updateOther(items => items.map((item, i) => i === index ? { ...item, amount: e.target.value } : item))} />
                        </div>
                      ))}
                    </div>
                    {canEdit && form.other.length < 12 && <Button variant="outline" className="w-full rounded-xl border-dashed sm:w-auto" type="button"
                      onClick={() => updateOther(items => [...items, { name: "", reference: "", amount: "0" }])}>
                      <Plus className="size-4" aria-hidden="true" /> إضافة تطبيق توصيل
                    </Button>}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-4 py-3">
                      <span className="text-sm font-medium">{isPosV2 ? "مستحقات القنوات الأخرى (بعد الحفظ)" : "إجمالي المبيعات اليدوية"}</span>
                      <strong dir="ltr" className="text-lg tabular-nums">{moneySar(manualChannelSales)}</strong>
                    </div></>}
                  </CardContent>
                </Card>
              </section>

              <section id="closing-collections" aria-labelledby="closing-collections-title">
                <Card className="gap-0 overflow-hidden rounded-2xl border-border/70 shadow-sm">
                  <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Wallet className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <CardTitle id="closing-collections-title" className="text-base sm:text-lg">2. التحصيل</CardTitle>
                        <p className="mt-1 text-xs text-muted-foreground">{serverOwned
                          ? "محسوب من فواتير الكاشير والمدفوعات المسجلة؛ مفيش حاجة بتتكتب بالإيد."
                          : "اكتب اللي اتحصّل بالفعل من الكاشير، مش إجمالي كل المبيعات."}</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5 px-4 py-5 sm:px-6">
                    {serverOwned ? <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl border border-border/70 p-4">
                        <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                          <Wallet className="size-4" aria-hidden="true" /><span className="text-xs">الخزنة / الدرج</span>
                        </div>
                        <p className="text-xs text-muted-foreground">كاش</p>
                        <p dir="ltr" className="mt-1 text-2xl font-bold tabular-nums">{hasServerTotals ? moneySar(expectedCash) : "—"}</p>
                      </div>
                      <div className="rounded-2xl border border-border/70 p-4">
                        <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                          <CreditCard className="size-4" aria-hidden="true" /><span className="text-xs">جهاز نقاط البيع</span>
                        </div>
                        <p className="text-xs text-muted-foreground">شبكة</p>
                        <p dir="ltr" className="mt-1 text-2xl font-bold tabular-nums">{hasServerTotals ? moneySar(expectedNetwork) : "—"}</p>
                      </div>
                      <div className="rounded-2xl border border-border/70 p-4">
                        <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                          <Globe className="size-4" aria-hidden="true" /><span className="text-xs">بوابة الدفع</span>
                        </div>
                        <p className="text-xs text-muted-foreground">ميسر</p>
                        <p dir="ltr" className="mt-1 text-2xl font-bold tabular-nums">{hasServerTotals ? moneySar(moyasarTotal) : "—"}</p>
                      </div>
                    </div> : <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-2xl border border-border/70 p-4">
                          <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                            <Wallet className="size-4" aria-hidden="true" /><span className="text-xs">الخزنة / الدرج</span>
                          </div>
                          {amountField("المدفوع كاش", "cash")}
                        </div>
                        <div className="rounded-2xl border border-border/70 p-4">
                          <div className="mb-2 flex items-center gap-2 text-muted-foreground">
                            <CreditCard className="size-4" aria-hidden="true" /><span className="text-xs">جهاز نقاط البيع</span>
                          </div>
                          {amountField("المدفوع شبكة", "card")}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Check className="size-4 text-primary" aria-hidden="true" />
                          <div>
                            <p className="text-sm font-semibold">ميسر — محسوب تلقائيًا</p>
                            <p className="text-xs text-muted-foreground">لا تضيف مبلغ ميسر للكاش أو الشبكة مرة ثانية.</p>
                          </div>
                        </div>
                        <strong dir="ltr" className="text-lg tabular-nums">{moneySar(automatic?.moyasarHalala ?? 0)}</strong>
                      </div>
                    </>}
                    {!isPosV2 && <div aria-label="التوقعات والتسوية المالية القديمة" className="space-y-3 rounded-2xl bg-muted/40 p-4">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Value label="المتوقع تحصيله محليًا" value={moneySar(view?.summary?.localExpectedHalala ?? 0)} />
                        <Value label="المعدود كاش وشبكة" value={moneySar(view?.summary?.localRecordedHalala ?? 0)} />
                        <Value label="مستحقات التطبيقات اليدوية" value={moneySar(view?.summary?.appReceivablesHalala ?? 0)} />
                        <Value label="المبيعات حسب التقفيلة القديمة" value={moneySar(view?.summary?.totalSalesHalala ?? 0)} />
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>فرق التحصيل المحلي</span><strong dir="ltr">{moneySar(view?.summary?.localDifferenceHalala ?? 0)}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>الفرق الكلي</span><strong dir="ltr">{moneySar(view?.summary?.overallDifferenceHalala ?? 0)}</strong>
                      </div>
                    </div>}
                    {serverOwned && <div aria-label="التوقعات والتسوية المالية" className="space-y-3 rounded-2xl bg-muted/40 p-4">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Value label="المفروض كاش" value={hasServerTotals ? moneySar(expectedCash) : "—"} />
                        <Value label="المفروض شبكة" value={hasServerTotals ? moneySar(expectedNetwork) : "—"} />
                        <Value label="مستحقات التطبيقات" value={hasServerTotals ? moneySar(expectedApps) : "—"} />
                        <Value label="الإجمالي المتوقع" value={hasServerTotals ? moneySar(expectedTotal) : "—"} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
                        <span className="font-semibold">كل اللي دخل النهارده (مع ميسر)</span>
                        <strong dir="ltr" className="tabular-nums">{hasServerTotals ? moneySar(grandTotal) : "—"}</strong>
                      </div>
                      <p className="text-xs leading-6 text-muted-foreground">
                        مفيش عدّ يدوي للدرج هنا: الأرقام دي هي اللي النظام مسجّله من فواتير الكاشير والمدفوعات.
                        لو عدّيت الدرج ولقيت فرق، بلّغ المدير علشان يراجع.
                      </p>
                    </div>}
                                    </CardContent>
                </Card>
              </section>

              <section id="closing-subscriptions" aria-labelledby="closing-subscriptions-title">
                <Card className="gap-0 overflow-hidden rounded-2xl border-border/70 shadow-sm">
                  <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <ShoppingBag className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <CardTitle id="closing-subscriptions-title" className="text-base sm:text-lg">3. الاشتراكات</CardTitle>
                        <p className="mt-1 text-xs text-muted-foreground">البيانات بتتحسب من المدفوعات المسجلة في النظام تلقائيًا.</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 px-4 py-5 sm:px-6">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <Value label="اشتراكات جديدة" value={String(automatic?.count ?? 0)} />
                      <Value label="تحصيل الاشتراكات (الكاش + الشبكة)" value={hasServerTotals ? moneySar(subscriptionCollections) : "—"} />
                      <Value label="عدد عمليات الدفع" value={String(automatic?.paymentCount ?? automatic?.rows.length ?? 0)} />
                    </div>
                    <div aria-label="تحصيل الاشتراكات حسب طريقة الدفع" className="grid grid-cols-2 gap-3">
                      <Value label="تحصيل اشتراكات كاش" value={hasServerTotals ? moneySar(subscriptionCash) : "—"} />
                      <Value label="تحصيل اشتراكات شبكة" value={hasServerTotals ? moneySar(subscriptionNetwork) : "—"} />
                    </div>
                    {(automatic?.rows ?? []).length > 0 && <div className="rounded-xl border">
                      <h3 className="border-b px-4 py-3 text-sm font-semibold">اشتراكات اليوم بالساعة <span className="font-normal text-muted-foreground">(بتوقيت السعودية)</span></h3>
                      <ul aria-label="اشتراكات اليوم بالساعة" className="max-h-96 divide-y overflow-auto">
                        {automatic?.rows.map(row => <li key={row.paymentId} className="flex items-center gap-3 px-4 py-3 text-sm">
                          <time dateTime={row.paidAt} className="w-16 shrink-0 font-bold tabular-nums">{paidTime(row.paidAt)}</time>
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-medium">{row.customerName || "عميل غير معروف"}</p>
                            <p className="text-xs text-muted-foreground">{row.paymentTypeLabelAr || "دفعة اشتراك"} • {methodName(row.method)}{row.paidAtInferred ? " • وقت تسجيل العملية" : ""}</p>
                          </div>
                          <strong className="shrink-0 tabular-nums"><bdi>{moneySar(row.amountHalala)}</bdi></strong>
                        </li>)}
                      </ul>
                    </div>}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
                      <div>
                        <p className="font-medium">مراجعة عمليات الاشتراكات</p>
                        <p className="text-xs text-muted-foreground">
                          {(automatic?.renewalPaymentsCount ?? 0)} تجديدات • {(automatic?.reviewPaymentsCount ?? 0)} عمليات تحتاج مراجعة
                        </p>
                      </div>
                      <Button variant="outline" type="button" className="rounded-xl" aria-expanded={showPayments}
                        aria-controls="closing-payment-details" onClick={() => setShowPayments(v => !v)}>
                        {showPayments ? "إخفاء التفاصيل" : "عرض التفاصيل"}
                        {showPayments ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </Button>
                    </div>
                    {((automatic?.reviewPaymentsCount ?? 0) > 0 || (automatic?.unknownHalala ?? 0) > 0) &&
                      <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        توجد عمليات تحتاج مراجعة؛ افتح التفاصيل وتأكد منها قبل الإرسال.
                      </div>}
                    {showPayments && <div id="closing-payment-details" className="space-y-4 rounded-xl border p-4">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Value label="تجديد الاشتراكات" value={String(automatic?.renewalPaymentsCount ?? 0)} />
                        <Value label="اشتراكات كاش" value={moneySar(automatic?.cashHalala ?? 0)} />
                        <Value label="اشتراكات شبكة" value={moneySar(automatic?.cardHalala ?? 0)} />
                        <Value label="استردادات محاسبية" value={moneySar(automatic?.refundsHalala ?? 0)} warning={(automatic?.refundsHalala ?? 0) > 0} />
                      </div>
                      <div className="flex justify-between gap-3 rounded-lg bg-muted/40 p-3 text-sm">
                        <span>صافي التحصيل المحاسبي بعد الاستردادات</span>
                        <strong dir="ltr">{moneySar(automatic?.accountingNetHalala ?? automatic?.amountHalala ?? 0)}</strong>
                      </div>
                      {(automatic?.refundsHalala ?? 0) > 0 && <p className="text-xs text-amber-700">
                        الاسترداد المحاسبي ليس دليلًا على خروج المبلغ فعليًا؛ تُراجع التسوية مع المدير.
                      </p>}
                      <div className="max-h-80 space-y-3 overflow-auto" aria-label="حركات دفع الاشتراكات">
                        {(automatic?.rows ?? []).length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">لا توجد عمليات مدفوعة في هذا اليوم.</p>}
                        {(automatic?.rows ?? []).map(row => <div key={row.paymentId} className="space-y-2 border-b pb-3 text-sm last:border-b-0">
                          <div className="flex flex-wrap justify-between gap-2">
                            <strong>{row.paymentTypeLabelAr || "دفعة اشتراك"}</strong>
                            <strong dir="ltr" className="tabular-nums">{moneySar(row.amountHalala)}</strong>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span>{row.customerName || "عميل غير معروف"}</span>
                            <span>{methodName(row.method)}</span>
                            <span>{row.sourceChannel === "app" ? "من التطبيق" : row.sourceChannel === "dashboard" ? "من الداشبورد" : "مصدر غير محدد"}</span>
                            <span>حالة الاشتراك: {row.subscriptionStatus || "غير متاحة"}</span>
                          </div>
                          <div className="space-y-1 text-xs">
                            <p>الاشتراك: <code dir="ltr" className="select-all break-all">{row.subscriptionId || "غير مرتبط"}</code></p>
                            <p>مرجع الدفع: <code dir="ltr" className="select-all break-all">{row.reference || row.paymentId}</code></p>
                          </div>
                          {(row.reviewReasons?.length ?? 0) > 0 && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                            {row.reviewReasons?.map((reason, i) => <p key={i}>{reason}</p>)}
                          </div>}
                        </div>)}
                      </div>
                    </div>}
                    {!serverOwned && <><button type="button" className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
                      aria-expanded={showCountCorrection} onClick={() => setShowCountCorrection(!showCountCorrection)}>
                      عدد الاشتراكات عند الموظف مختلف؟
                      {showCountCorrection ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    </button>
                    {showCountCorrection && <div className="space-y-2 rounded-xl border p-4">
                      <Label htmlFor="confirmed-count">عدد الاشتراكات الجديدة المؤكد من الموظف</Label>
                      <Input id="confirmed-count" dir="ltr" type="number" min="0" step="1" className="h-11 max-w-xs rounded-xl text-left"
                        disabled={!canEdit} placeholder={String(automatic?.count ?? 0)} value={form.confirmedCount}
                        onChange={e => change("confirmedCount", e.target.value)} />
                      <p className="text-xs text-muted-foreground">
                        سيظل رقم النظام كما هو. سجّل العدد الفعلي لو مختلف، واكتب السبب في المراجعة.
                      </p>
                      <p className={countDiff === 0 ? "text-xs text-emerald-700" : "text-xs text-amber-700"}>
                        فرق العدد: {countDiff}
                      </p>
                    </div>}</>}
                  </CardContent>
                </Card>
              </section>

              <section id="closing-review" aria-labelledby="closing-review-title">
                <Card className="gap-0 overflow-hidden rounded-2xl border-border/70 shadow-sm">
                  <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <FileCheck2 className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <CardTitle id="closing-review-title" className="text-base sm:text-lg">4. مراجعة التقفيلة</CardTitle>
                        <p className="mt-1 text-xs text-muted-foreground">راجع الفرق واكتب السبب لو فيه أي اختلاف.</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 px-4 py-5 sm:px-6">
                    <div className="space-y-2 rounded-2xl bg-muted/40 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span>الإجمالي المتوقع من النظام (كاش + شبكة + تطبيقات)</span><strong dir="ltr">{hasServerTotals ? moneySar(expectedTotal) : "—"}</strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span>المعدود + مستحقات التطبيقات بعد التسويات</span><strong dir="ltr">{hasServerTotals ? moneySar(reconciledTotal) : "—"}</strong>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-base">
                        <span className="font-semibold">فرق التقفيلة</span>
                        <strong dir="ltr" className={hasServerTotals && difference === 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}>
                          {hasServerTotals ? moneySar(difference) : "—"}
                        </strong>
                      </div>
                    </div>
                    {reviewNeeded ? <div role="alert" className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      توجد أسباب مراجعة صادرة من السيرفر. اكتب السبب قبل الإرسال.
                    </div> : <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/20 dark:text-emerald-300">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                      المبالغ متطابقة ولا توجد ملاحظات تستدعي التوضيح حسب البيانات الحالية.
                    </div>}
                    {reasonCodes.length > 0 && <ul aria-label="أسباب الفرق من السيرفر" className="list-disc space-y-1 ps-5 text-sm">
                        {reasonCodes.map(code => <li key={code}>{closingReasonLabel(code)}</li>)}
                      </ul>}
                      {edited && <p className="text-xs text-muted-foreground">أسباب المراجعة صادرة من آخر نسخة محفوظة؛ الحفظ يحدث الحساب من السيرفر.</p>}
                      {serverOwned
                        ? (view.discrepancyReason || view.notes) && <div className="space-y-1 rounded-xl border p-3 text-sm">
                          <p className="font-medium">ملاحظات السيرفر على التقفيلة</p>
                          {view.discrepancyReason && <p className="text-muted-foreground">{view.discrepancyReason}</p>}
                          {view.notes && <p className="text-xs text-muted-foreground">{view.notes}</p>}
                        </div>
                        : <>
                          <div className="space-y-2">
                            <Label htmlFor="discrepancy-reason">
                              {reviewNeeded ? "سبب الفرق أو الملاحظة (مطلوب)" : "سبب الفرق أو الملاحظة (اختياري)"}
                            </Label>
                            <Textarea id="discrepancy-reason" disabled={!canEdit} rows={3} className="min-h-24 rounded-xl"
                              placeholder="مثلاً: يوجد اشتراك ملغي، أو مبلغ الشبكة لم يظهر في التقرير..."
                              value={form.discrepancyReason} onChange={e => change("discrepancyReason", e.target.value)} />
                            {reviewNeeded && !form.discrepancyReason.trim() && <p className="text-xs text-amber-700">اكتب سبب الاختلاف لتقدر ترسل التقفيلة للمراجعة.</p>}
                          </div>
                          <button type="button" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                            aria-expanded={showExtraNotes} onClick={() => setShowExtraNotes(!showExtraNotes)}>
                            ملاحظات إضافية (اختياري) {showExtraNotes ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                          </button>
                          {showExtraNotes && <div className="space-y-2">
                            <Label htmlFor="closing-notes">ملاحظات الموظف</Label>
                            <Textarea id="closing-notes" disabled={!canEdit} rows={2} className="rounded-xl" value={form.notes}
                              onChange={e => change("notes", e.target.value)} placeholder="أي تفاصيل تفيد المدير عند المراجعة..." />
                          </div>}
                        </>}
                    <div className="flex items-start gap-2 text-xs leading-6 text-muted-foreground">
                      <Info className="mt-1 size-4 shrink-0" aria-hidden="true" />
                      هنجرستيشن وكيتا مستحقات وليست بالضرورة أموالًا وصلت البنك. المبيعات لا تعني صافي الربح.
                    </div>
                    {canApprove && (view.returnedSnapshots?.length ?? 0) > 0 && <details className="rounded-xl border p-3 text-sm">
                      <summary className="cursor-pointer font-medium">سجل الإرجاعات المؤرشف ({view.returnedSnapshots?.length})</summary>
                      <div className="mt-3 space-y-3">{view.returnedSnapshots?.map((entry, j) => (
                        <div key={j} className="space-y-1 border-b pb-2">
                          <p>{new Date(entry.at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })} — {entry.reason}</p>
                          <p className="text-xs text-muted-foreground">الموظف: {entry.actor} · النسخة: {entry.snapshot.closingVersion}</p>
                          <p className="text-xs">الإجمالي المجمد: {moneySar(entry.snapshot.expectedTotals?.expected?.totalHalalas ?? 0)}</p>
                        </div>))}</div>
                    </details>}
                    {view.history.length > 0 && <details className="rounded-xl border p-3 text-sm">
                      <summary className="cursor-pointer font-medium">سجل الإجراءات ({view.history.length})</summary>
                      <div className="mt-3 space-y-2">{view.history.map((entry, i) =>
                        <div key={i} className="border-b py-2 last:border-b-0">
                          <span>{entry.action} — {new Date(entry.at).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })}</span>
                          {entry.reason && <p className="text-muted-foreground">{entry.reason}</p>}
                        </div>)}</div>
                    </details>}
                  </CardContent>
                </Card>
              </section>

              {status === "submitted" && <Card className="rounded-2xl border-border/70">
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start gap-2 text-sm">
                    <FileCheck2 className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    تم إرسال التقفيلة، وهي الآن مقفلة بانتظار اعتماد المدير.
                  </div>
                  {canApprove && <div className="space-y-3">
                    <Button disabled={action.isPending} className="h-11 rounded-xl" onClick={() => action.mutate("approve")}>
                      <CheckCircle2 className="size-4" aria-hidden="true" /> اعتماد التقفيلة
                    </Button>
                    <div className="space-y-2 border-t pt-3">
                      <Label htmlFor="return-reason">أو إرجاع التقفيلة للموظف مع السبب</Label>
                      <Textarea id="return-reason" className="rounded-xl" value={returnReason} onChange={e => setReturnReason(e.target.value)} />
                      <Button variant="outline" disabled={action.isPending || !returnReason.trim()} className="rounded-xl" onClick={() => action.mutate("return")}>إرجاع للتعديل</Button>
                    </div>
                  </div>}
                </CardContent>
              </Card>}
              {status === "approved" && <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-300">
                <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
                التقفيلة معتمدة ومقفلة. أي تصحيح مالي بعد الاعتماد يحتاج إجراء إداري منفصل.
              </div>}

              {serverOwned && !locked && <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
                  <ClipboardCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    التقفيلة بتتعمل لوحدها مع نهاية يوم العمل
                    {bounds ? <> الساعة <bdi>{bounds.cutoff}</bdi></> : null} بتوقيت السعودية،
                    من فواتير الكاشير والمدفوعات المسجلة. مفيش حاجة محتاجة تتكتب، وتقدر تطبع الفاتورة في أي وقت.
                    {canApprove && businessDayEnded
                      ? " اليوم ده خلص ولسه متقفلش — اقفله دلوقتي بنفس الحساب."
                      : ""}
                  </span>
                </div>
                {/* Recovery only: the day already ended and the scheduler did not
                    close it, usually because POS_V2 was activated afterwards. */}
                {canApprove && businessDayEnded && <Button className="h-11 shrink-0 rounded-xl"
                  disabled={autoClose.isPending || action.isPending}
                  onClick={() => {
                    if (window.confirm(`اقفل يوم ${date} دلوقتي من فواتير الكاشير والمدفوعات؟`)) {
                      autoClose.mutate();
                    }
                  }}>
                  {autoClose.isPending ? "جارٍ القفل..." : "اقفل اليوم ده دلوقتي"}
                </Button>}
              </div>}
              {!locked && !serverOwned && <div className="sticky bottom-3 z-20 rounded-2xl border border-border/70 bg-background/95 p-3 shadow-lg shadow-black/10 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{edited ? "فيه بيانات جديدة لسه متحفظتش" : "جاهز للحفظ أو الإرسال"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">يمكنك حفظ مسودة وترجع تكمل في أي وقت.</p>
                  </div>
                  <div className="flex w-full gap-2 sm:w-auto">
                    <Button variant="outline" className="h-11 flex-1 rounded-xl sm:flex-initial"
                      disabled={action.isPending} onClick={() => {
                        try { parseForm(form, view?.closingVersion ?? "LEGACY_V1"); action.mutate("save"); } catch (e) { toast.error(formatError(e)); }
                      }}>
                      <Save className="size-4" aria-hidden="true" /> حفظ مسودة
                    </Button>
                    <Button className="h-11 flex-1 rounded-xl sm:flex-initial"
                      disabled={action.isPending || !hasServerTotals || manualConflicts.length > 0}
                      onClick={() => {
                        try {
                          parseForm(form, view?.closingVersion ?? "LEGACY_V1");
                          if (!businessDayEnded && !window.confirm(
                            "يوم العمل لسه مخلصش. أي بيع بعد كده مش هيدخل التقفيلة دي. تكمّل إرسال؟")) return;
                          // The backend validates the saved counted inputs and returns the final reason codes.
                          action.mutate("submit");
                        } catch (e) { toast.error(formatError(e)); }
                      }}>
                      <Send className="size-4" aria-hidden="true" />
                      {action.isPending ? "جارٍ الحفظ..." : "حفظ وإرسال"}
                    </Button>
                  </div>
                </div>
              </div>}
            </>
          ) : null}
    </div>
  );
}

function Value({ label, value, warning = false }: { label: string; value: string; warning?: boolean }) {
  return <div className={`rounded-xl border p-3 ${warning ? "border-amber-400 bg-amber-50/50 dark:bg-amber-950/20" : "bg-muted/20"}`}>
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="mt-1 text-lg font-semibold" dir="auto">{value}</div>
  </div>;
}
