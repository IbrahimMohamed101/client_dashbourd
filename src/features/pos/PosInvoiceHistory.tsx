import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { parseApiError } from "@/lib/apiErrors";
import { formatPreviewAmount } from "./previewCatalog";
import type { PublishedPosCatalog } from "./catalogApi";
import { POS_CHANNEL_FALLBACK_LABELS, posChannelLabel } from "./posSaleChannels";
import {
  recordPosReprint, searchPosRefunds, searchPosSales,
  type PosInvoice, type PosPagination, type PosRefund, type PosRefundHistory, type PosSaleRow, type PosSalesHistory,
} from "./financialApi";
import { PosInvoiceReceipt, PosCreditNoteReceipt } from "./PosInvoiceReceipt";
import { PosRefundDialog } from "./PosRefundDialog";
import { PosSaleDetails, RefundStatusBadge } from "./PosSaleDetails";
import { readPosCartDraft, writePosCartDraft, type PosCartDraft } from "./posCartDraft";
import { cartFromInvoice } from "./posReorder";
import { periodRange, SALES_PERIODS, type SalesPeriod } from "./posSalesPeriods";
import { posDateTime, posPaymentLabel } from "./posSalesFormat";

const selectClass = "min-h-12 rounded-md border bg-background px-3";
const refundMethodLabel = { cash: "كاش", network: "شبكة", external: "خارجي" } as const;

type Printing = { kind: "sale"; doc: PosInvoice } | { kind: "refund"; doc: PosRefund };
type Reorder = { draft: PosCartDraft; unavailable: string[]; replacesCart: boolean };

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground tabular-nums">{hint}</p>}
    </div>
  );
}

function Pager({ pagination, busy, onPage }: { pagination: PosPagination; busy: boolean; onPage: (page: number) => void }) {
  if (pagination.pages <= 1) return null;
  return (
    <nav aria-label="صفحات السجل" className="flex items-center justify-center gap-3 pt-3 text-sm">
      <Button type="button" variant="outline" className="min-h-11" disabled={busy || pagination.page <= 1}
        onClick={() => onPage(pagination.page - 1)}>السابق</Button>
      <span className="tabular-nums">صفحة {pagination.page} من {pagination.pages}</span>
      <Button type="button" variant="outline" className="min-h-11" disabled={busy || pagination.page >= pagination.pages}
        onClick={() => onPage(pagination.page + 1)}>التالي</Button>
    </nav>
  );
}

export function PosInvoiceHistory({ onSale, catalog }: { onSale: () => void; catalog: PublishedPosCatalog }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<"sales" | "refunds">("sales");
  const [period, setPeriod] = useState<SalesPeriod>("today");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [businessDate, setBusinessDate] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("");
  const [payment, setPayment] = useState("");
  const [refund, setRefund] = useState("");
  // Phones only: the filters would push the invoices off the first screen.
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [sales, setSales] = useState<PosSalesHistory | null>(null);
  const [refunds, setRefunds] = useState<PosRefundHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [details, setDetails] = useState<PosSaleRow | null>(null);
  const [printing, setPrinting] = useState<Printing | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [returning, setReturning] = useState<PosSaleRow | null>(null);
  const [recorded, setRecorded] = useState<{ refund: PosRefund; invoice: PosSaleRow | null } | null>(null);
  const [creditNote, setCreditNote] = useState<PosRefund | null>(null);
  const [reorder, setReorder] = useState<Reorder | null>(null);

  // Typing settles before the server is asked; every other filter applies at once.
  useEffect(() => {
    if (searchText.trim() === search) return;
    const timer = window.setTimeout(() => { setSearch(searchText.trim()); setPage(1); }, 350);
    return () => window.clearTimeout(timer);
  }, [searchText, search]);

  // The first request carries no dates: the server answers with its own business day.
  const range = period === "custom" ? custom
    : period === "today" || !businessDate ? { from: "", to: "" } : periodRange(period, businessDate);
  const { from, to } = range;
  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the request starts with this effect
    setLoading(true);
    setError(null);
    const request = tab === "sales"
      ? searchPosSales({ from, to, q: search, channel, payment, refund, page })
        .then(data => { if (active) { setSales(data); setBusinessDate(data.currentBusinessDate); } })
      : searchPosRefunds({ from, to, page })
        .then(data => { if (active) { setRefunds(data); setBusinessDate(data.currentBusinessDate); } });
    void request.catch(cause => {
      if (active) setError(parseApiError(cause).message || "السجل محملش. اتأكد من النت واضغط تحديث.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, from, to, search, channel, payment, refund, page, reload]);

  const filter = <T,>(set: (value: T) => void) => (value: T) => { set(value); setPage(1); };
  const channels = catalog.channels ?? [];
  const channelIds = [...new Set(["restaurant", ...channels.map(item => item.id), ...Object.keys(POS_CHANNEL_FALLBACK_LABELS)])];
  const isManager = user?.role === "admin" || user?.role === "superadmin";

  function refundBlockedReason(row: PosSaleRow): string | null {
    if (row.refundStatus === "full") return "الفاتورة دي رجعت بالكامل.";
    if (sales?.refundScope === "any_day") return null;
    if (sales?.refundScope === "same_day") {
      return row.businessDate === sales.currentBusinessDate ? null : "الفاتورة من يوم سابق — استرجاعها للمدير بس.";
    }
    return "حسابك معندوش صلاحية الاسترجاع.";
  }
  function logPrint({ kind, doc }: Printing) {
    setPrintNotice(null);
    void recordPosReprint(kind, doc._id)
      .catch(() => setPrintNotice(`النسخة اتطبعت، بس الطباعة متسجلتش على ${doc.number}.`));
  }
  function openSale(draft: PosCartDraft) {
    writePosCartDraft(user?.id, draft);
    onSale();
  }
  function startReorder(invoice: PosInvoice) {
    const { draft, unavailable } = cartFromInvoice(invoice, catalog);
    const replacesCart = Boolean(readPosCartDraft(user?.id, catalog));
    setDetails(null);
    if (!unavailable.length && !replacesCart && draft.lines.length) openSale(draft);
    else setReorder({ draft, unavailable, replacesCart });
  }
  const refresh = () => setReload(value => value + 1);
  const summary = sales?.summary;
  const activeFilters = [channel, payment, refund].filter(Boolean).length;
  const redo = recorded?.invoice;

  return (
    <section dir="rtl" aria-label="سجل المبيعات" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">سجل المبيعات</h2>
          <p className="hidden text-sm text-muted-foreground sm:block">دوّر على أي فاتورة، اطبعها تاني، أو استرجعها.</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="min-h-12" onClick={refresh}>تحديث</Button>
          <Button type="button" className="min-h-12" onClick={onSale}>طلب جديد</Button>
        </div>
      </header>

      <div role="group" aria-label="نوع السجل" className="flex gap-2">
        {([["sales", "الفواتير"], ["refunds", "المرتجعات"]] as const).map(([id, label]) => (
          <Button key={id} type="button" className="min-h-11" variant={tab === id ? "default" : "outline"}
            aria-pressed={tab === id} onClick={() => { setTab(id); setPage(1); }}>{label}</Button>
        ))}
      </div>

      <div className="space-y-3 rounded-xl border bg-card p-3">
        {tab === "sales" && (
          <label className="grid gap-1 text-sm">بحث
            <Input type="search" aria-label="بحث الفواتير" className="min-h-12" value={searchText}
              placeholder="رقم الفاتورة، رقم طلب التطبيق، الموظف أو الصنف"
              onChange={event => setSearchText(event.target.value)} />
          </label>
        )}
        <div role="group" aria-label="الفترة" className="flex flex-wrap gap-2">
          {SALES_PERIODS.map(({ id, label }) => (
            <Button key={id} type="button" variant={period === id ? "secondary" : "outline"} aria-pressed={period === id}
              className={"min-h-11 " + (period === id ? "border border-primary font-bold" : "")}
              onClick={() => {
                if (id === "custom" && businessDate) {
                  setCustom(period === "custom" || period === "today" ? { from: businessDate, to: businessDate }
                    : periodRange(period, businessDate));
                }
                filter(setPeriod)(id);
              }}>{label}</Button>
          ))}
        </div>
        {period === "custom" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">من يوم
              <Input type="date" className="min-h-12" value={custom.from} max={custom.to || undefined}
                onChange={event => filter(setCustom)({ ...custom, from: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">لحد يوم
              <Input type="date" className="min-h-12" value={custom.to} min={custom.from || undefined} max={businessDate ?? undefined}
                onChange={event => filter(setCustom)({ ...custom, to: event.target.value })} />
            </label>
          </div>
        )}
        {tab === "sales" && (
          <Button type="button" variant="outline" className="min-h-11 w-full sm:hidden" aria-expanded={showFilters}
            onClick={() => setShowFilters(value => !value)}>
            {showFilters ? "إخفاء الفلاتر" : "فلاتر أكتر"}{activeFilters > 0 && ` (${activeFilters})`}
          </Button>
        )}
        {tab === "sales" && (
          <div className={"gap-3 sm:grid sm:grid-cols-3 " + (showFilters ? "grid" : "hidden")}>
            <label className="grid gap-1 text-sm">القناة
              <select aria-label="قناة الفواتير" className={selectClass} value={channel}
                onChange={event => filter(setChannel)(event.target.value)}>
                <option value="">كل القنوات</option>
                {channelIds.map(id => <option value={id} key={id}>{posChannelLabel(id, channels)}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">الدفع
              <select aria-label="طريقة الدفع" className={selectClass} value={payment}
                onChange={event => filter(setPayment)(event.target.value)}>
                <option value="">كل الطرق</option>
                <option value="cash">كاش</option>
                <option value="network">شبكة</option>
                <option value="split">كاش + شبكة</option>
                <option value="app_receivable">على التطبيق</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">المرتجع
              <select aria-label="حالة المرتجع" className={selectClass} value={refund}
                onChange={event => filter(setRefund)(event.target.value)}>
                <option value="">الكل</option>
                <option value="none">من غير مرتجع</option>
                <option value="any">فيها مرتجع</option>
                <option value="full">مرتجعة بالكامل</option>
              </select>
            </label>
          </div>
        )}
      </div>

      {recorded && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/50 p-3 text-sm">
          <p>
            اتسجل المرتجع <bdi>{recorded.refund.number}</bdi> بقيمة {formatPreviewAmount(recorded.refund.totals.grossHalalas)}.
            {" "}رجّع المبلغ للعميل بنفسك — النظام مبيحوّلش فلوس.
          </p>
          <div className="flex flex-wrap gap-2">
            {user?.id && redo && <Button type="button" className="min-h-11" onClick={() => startReorder(redo)}>
              اعمل الطلب من جديد بعد التعديل
            </Button>}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setRecorded(null)}>تمام</Button>
          </div>
        </div>
      )}
      {printNotice && <p role="alert" className="rounded-xl border p-3 text-sm text-destructive">{printNotice}</p>}
      {error && <p role="alert" className="rounded-xl border p-3 text-destructive">{error}</p>}
      {tab === "sales" && sales?.range.allDates && !error && (
        <p className="text-sm text-muted-foreground">البحث برقم بيدوّر في كل الأيام، مش في الفترة المختارة بس.</p>
      )}

      {tab === "sales" && summary && !error && (
        <div aria-label="ملخص الفواتير الظاهرة" role="group" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="عدد الفواتير" value={String(summary.invoiceCount)} />
          <Tile label="إجمالي المبيعات" value={formatPreviewAmount(summary.grossHalalas)}
            hint={`كاش ${formatPreviewAmount(summary.cashHalalas)} · شبكة ${formatPreviewAmount(summary.networkHalalas)} · تطبيقات ${formatPreviewAmount(summary.appHalalas)}`} />
          <Tile label="رجع من الفواتير دي" value={formatPreviewAmount(summary.refundedHalalas)} />
          <Tile label="الصافي" value={formatPreviewAmount(summary.netHalalas)} />
        </div>
      )}
      {tab === "refunds" && refunds && !error && (
        <div aria-label="ملخص المرتجعات" role="group" className="grid grid-cols-2 gap-3">
          <Tile label="عدد المرتجعات" value={String(refunds.summary.refundCount)} />
          <Tile label="إجمالي اللي رجع" value={formatPreviewAmount(refunds.summary.grossHalalas)} hint="بيوم رجوع الفلوس، زي التقفيلة" />
        </div>
      )}

      {!error && (
        <div className="rounded-xl border bg-card p-3" aria-busy={loading}>
          {tab === "sales" ? (
            !sales ? <p role="status">جاري تحميل الفواتير…</p> : sales.items.length === 0 ? (
              <p role="status" className="p-5 text-center text-muted-foreground">
                {loading ? "جاري البحث…" : "لا توجد فواتير مطابقة. غيّر الفترة أو امسح البحث."}
              </p>
            ) : (
              <div className={"overflow-x-auto" + (loading ? " opacity-60" : "")}>
                <table className="w-full border-collapse text-right text-sm">
                  <thead><tr className="bg-muted">
                    <th className="p-3">الفاتورة</th>
                    <th className="hidden p-3 md:table-cell">الوقت</th>
                    <th className="hidden p-3 md:table-cell">القناة</th>
                    <th className="hidden p-3 lg:table-cell">الدفع</th>
                    <th className="hidden p-3 lg:table-cell">الموظف</th>
                    <th className="p-3">الإجمالي</th>
                    <th className="p-3"><span className="sr-only">الإجراء</span></th>
                  </tr></thead>
                  <tbody>
                    {sales.items.map(row => (
                      <tr key={row._id} className="border-t">
                        <td className="p-3">
                          <span className="flex flex-wrap items-center gap-2 font-semibold">
                            <bdi>{row.number}</bdi><RefundStatusBadge status={row.refundStatus} />
                          </span>
                          {row.externalOrderNumber && <span className="block text-xs text-muted-foreground">طلب <bdi>{row.externalOrderNumber}</bdi></span>}
                          {row.staff && <span className="block text-xs text-primary">للموظف {row.staff.name}{row.staff.freeMeal ? " · فيها وجبة مجانية" : ""}</span>}
                          <span className="block text-xs text-muted-foreground md:hidden">{posDateTime(row.issuedAt)} · {posChannelLabel(row.channel, channels)}</span>
                        </td>
                        <td className="hidden p-3 whitespace-nowrap md:table-cell">{posDateTime(row.issuedAt)}</td>
                        <td className="hidden p-3 md:table-cell">{posChannelLabel(row.channel, channels)}</td>
                        <td className="hidden p-3 lg:table-cell">{posPaymentLabel(row)}</td>
                        <td className="hidden p-3 lg:table-cell">{row.actor.name ?? row.actor.email}</td>
                        <td className="p-3 tabular-nums">
                          {formatPreviewAmount(row.totals.grossHalalas)}
                          {row.refundedHalalas > 0 && <span className="block text-xs text-destructive">رجع {formatPreviewAmount(row.refundedHalalas)}</span>}
                        </td>
                        <td className="p-3">
                          <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" className="min-h-12 min-w-12 gap-2"
                              aria-label={"طباعة نسخة من " + row.number}
                              onClick={() => setPrinting({ kind: "sale", doc: row })}>
                              <Printer aria-hidden="true" className="size-4" /><span className="hidden xl:inline">طباعة</span>
                            </Button>
                            <Button type="button" variant="outline" className="min-h-12"
                              aria-label={"تفاصيل " + row.number} onClick={() => setDetails(row)}>التفاصيل</Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : !refunds ? <p role="status">جاري تحميل المرتجعات…</p> : refunds.items.length === 0 ? (
            <p role="status" className="p-5 text-center text-muted-foreground">
              {loading ? "جاري البحث…" : "مفيش مرتجعات في الفترة دي."}
            </p>
          ) : (
            <ul className={"divide-y" + (loading ? " opacity-60" : "")}>
              {refunds.items.map(row => (
                <li key={row._id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold"><bdi>{row.number}</bdi> <span className="font-normal text-muted-foreground">من فاتورة <bdi>{row.invoiceNumber}</bdi></span></p>
                    <p className="break-words">{row.reason}</p>
                    <p className="text-xs text-muted-foreground">{posDateTime(row.recordedAt)} · {row.actor.name ?? row.actor.email} · {refundMethodLabel[row.method]}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{formatPreviewAmount(row.totals.grossHalalas)}</span>
                    <Button type="button" variant="outline" className="min-h-12 min-w-12"
                      aria-label={"طباعة نسخة من " + row.number}
                      onClick={() => setPrinting({ kind: "refund", doc: row })}>
                      <Printer aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {tab === "sales" ? sales && <Pager pagination={sales.pagination} busy={loading} onPage={setPage} />
            : refunds && <Pager pagination={refunds.pagination} busy={loading} onPage={setPage} />}
        </div>
      )}

      {details && <PosSaleDetails key={details._id} invoice={details} channels={channels}
        refundBlockedReason={refundBlockedReason(details)}
        onClose={() => setDetails(null)}
        onPrint={() => { setPrinting({ kind: "sale", doc: details }); setDetails(null); }}
        onPrintRefund={doc => { setPrinting({ kind: "refund", doc }); setDetails(null); }}
        onRefund={() => { setReturning(details); setDetails(null); }}
        onReorder={user?.id ? () => startReorder(details) : undefined} />}
      {printing?.kind === "sale" && <PosInvoiceReceipt key={printing.doc._id} invoice={printing.doc} channels={channels}
        reprint autoPrint onPrint={() => logPrint(printing)} onClose={() => setPrinting(null)} />}
      {printing?.kind === "refund" && <PosCreditNoteReceipt key={printing.doc._id} refund={printing.doc}
        reprint autoPrint onPrint={() => logPrint(printing)} onClose={() => setPrinting(null)} />}
      {creditNote && <PosCreditNoteReceipt refund={creditNote} onClose={() => setCreditNote(null)} />}
      {returning && <PosRefundDialog key={returning._id} invoice={returning} operatorId={user?.id}
        canReturnStaffMeal={isManager}
        onClose={() => setReturning(null)}
        onRecorded={saved => {
          // A recovered earlier attempt can belong to another invoice; then there is nothing here to redo.
          setRecorded({ refund: saved, invoice: saved.invoiceId === returning._id ? returning : null });
          setCreditNote(saved);
          setReturning(null);
          refresh();
        }} />}
      {reorder && (
        <Dialog open onOpenChange={open => { if (!open) setReorder(null); }}>
          <DialogContent dir="rtl" className="text-right">
            <DialogHeader>
              <DialogTitle>إعادة الطلب</DialogTitle>
              <DialogDescription>
                الأصناف هتتفتح في شاشة البيع بأسعار المنيو الحالية، من غير خصومات الفاتورة القديمة.
              </DialogDescription>
            </DialogHeader>
            {reorder.replacesCart && <p className="text-sm font-semibold">عندك طلب مفتوح في السلة دلوقتي، وهيتشال ويتحط ده مكانه.</p>}
            {reorder.unavailable.length > 0 && (
              <div className="text-sm">
                <p className="font-semibold">أصناف مش متاحة دلوقتي ومش هتتضاف:</p>
                <ul className="list-disc ps-5">{reorder.unavailable.map((name, index) => <li key={index}>{name}</li>)}</ul>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-12" onClick={() => setReorder(null)}>رجوع</Button>
              <Button type="button" className="min-h-12" disabled={!reorder.draft.lines.length}
                onClick={() => openSale(reorder.draft)}>افتح الطلب</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
