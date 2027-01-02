// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PosInvoiceHistory } from "./PosInvoiceHistory";
import {
  getPosSaleTimeline, recordPosReprint, searchPosRefunds, searchPosSales,
  type PosRefund, type PosSaleRow, type PosSalesHistory,
} from "./financialApi";
import type { PublishedPosCatalog } from "./catalogApi";
import { cartLineId, readPosCartDraft, writePosCartDraft } from "./posCartDraft";
import { categories, channels, previewProducts } from "./previewCatalog";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "synthetic-operator", role: "cashier" } }),
}));
vi.mock("./financialApi", () => ({
  searchPosSales: vi.fn(), searchPosRefunds: vi.fn(), getPosSaleTimeline: vi.fn(), recordPosReprint: vi.fn(),
}));
const refundResult = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("./PosRefundDialog", () => ({
  PosRefundDialog: ({ onRecorded }: { onRecorded: (refund: unknown) => void }) =>
    <button type="button" onClick={() => onRecorded(refundResult.current)}>سجل المرتجع التجريبي</button>,
}));

const catalog: PublishedPosCatalog = {
  revision: 3, categories: [...categories], products: previewProducts,
  channels: [...channels, { id: "jahez", label: "جاهز منشور" }],
};
const product = previewProducts.find(item => item.variants[0]?.prices.restaurant != null)!;
const variant = product.variants[0];
const row = {
  _id: "sale-1", number: "QA-000001", sequence: 1, publishedRevision: 3,
  channel: "restaurant", serviceMode: "restaurant",
  actor: { id: "synthetic-operator", name: "اختبار", email: "qa@example.test", role: "cashier" },
  issuedAt: "2026-12-31T10:00:00Z", note: "synthetic-only",
  lines: [{ id: "line", parentLineId: null, kind: "product", productId: product.id,
    variantId: variant.id, variantLabel: variant.label, name: product.name, quantity: 2,
    unitPriceHalalas: 700, beforeDiscountHalalas: 1400, lineDiscountHalalas: 0,
    invoiceDiscountPartHalalas: 0, grossHalalas: 1400, vatHalalas: 182, netHalalas: 1218, discount: null }],
  totals: { beforeDiscountHalalas: 1400, lineDiscountHalalas: 0, invoiceDiscountHalalas: 0,
    totalDiscountHalalas: 0, grossHalalas: 1400, netHalalas: 1218, vatHalalas: 182 },
  tender: { method: "network" }, externalOrderNumber: null, appPaymentStatus: null,
  businessDate: "2026-12-31", refundStatus: "none", refundedHalalas: 0, refundCount: 0,
} as PosSaleRow;
const refund = {
  _id: "refund-1", number: "QA-R-000001", invoiceId: "sale-1", invoiceNumber: "QA-000001",
  reason: "صنف غلط", method: "network", lines: [], recordedAt: "2026-12-31T11:00:00Z", note: "",
  totals: { grossHalalas: 700, vatHalalas: 91, netHalalas: 609 }, actor: row.actor,
} as PosRefund;
function history(items: PosSaleRow[], over: Partial<PosSalesHistory> = {}): PosSalesHistory {
  return {
    items, pagination: { page: 1, limit: 25, total: items.length, pages: 1 },
    summary: { invoiceCount: items.length, grossHalalas: 1400, refundedHalalas: 0, netHalalas: 1400,
      cashHalalas: 0, networkHalalas: 1400, appHalalas: 0 },
    range: { from: "2026-12-31", to: "2026-12-31", allDates: false },
    currentBusinessDate: "2026-12-31", refundScope: "same_day", ...over,
  };
}
const lastQuery = () => vi.mocked(searchPosSales).mock.lastCall?.[0];
const print = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  window.print = print;
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.mocked(searchPosSales).mockResolvedValue(history([row]));
  vi.mocked(getPosSaleTimeline).mockResolvedValue({ events: [], refunds: [] });
  vi.mocked(recordPosReprint).mockResolvedValue();
  refundResult.current = refund;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const open = (onSale = vi.fn()) => {
  render(<PosInvoiceHistory catalog={catalog} onSale={onSale} />);
  return onSale;
};

describe("POS sales log: finding an invoice", () => {
  it("names channels from the published catalog, then the Arabic fallback, then the id", async () => {
    vi.mocked(searchPosSales).mockResolvedValue(history([
      { ...row, _id: "a", number: "QA-1", channel: "jahez" },
      { ...row, _id: "b", number: "QA-2", channel: "future-id" },
    ]));
    open();
    expect(await screen.findByRole("cell", { name: "جاهز منشور" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "future-id" })).toBeInTheDocument();
  });

  it("lets the server search and filter, and goes back to page one", async () => {
    vi.mocked(searchPosSales).mockResolvedValue(history([row], { pagination: { page: 1, limit: 25, total: 60, pages: 3 } }));
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "التالي" }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ page: 2 }));
    await user.type(screen.getByRole("searchbox", { name: "بحث الفواتير" }), "K-77");
    await waitFor(() => expect(lastQuery()).toMatchObject({ q: "K-77", page: 1 }));
    // Settled typing is one request, not one per letter.
    expect(vi.mocked(searchPosSales).mock.calls.filter(([query]) => query.q)).toHaveLength(1);
    await user.selectOptions(screen.getByRole("combobox", { name: "طريقة الدفع" }), "cash");
    await user.selectOptions(screen.getByRole("combobox", { name: "حالة المرتجع" }), "full");
    await user.selectOptions(screen.getByRole("combobox", { name: "قناة الفواتير" }), "jahez");
    await waitFor(() => expect(lastQuery())
      .toMatchObject({ q: "K-77", payment: "cash", refund: "full", channel: "jahez" }));
  });

  it("counts days from the server's business day, not the device's date", async () => {
    vi.mocked(searchPosSales).mockResolvedValue(history([row], { currentBusinessDate: "2027-01-01" }));
    const user = userEvent.setup();
    open();
    await screen.findByText("QA-000001");
    expect(vi.mocked(searchPosSales).mock.calls[0][0]).toMatchObject({ from: "", to: "" });
    await user.click(screen.getByRole("button", { name: "امبارح" }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ from: "2026-12-31", to: "2026-12-31" }));
    await user.click(screen.getByRole("button", { name: "آخر 7 أيام" }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ from: "2026-12-26", to: "2027-01-01" }));
  });

  it("keeps the newest answer when an older request comes back late", async () => {
    let late: (value: PosSalesHistory) => void = () => undefined;
    vi.mocked(searchPosSales).mockReturnValueOnce(new Promise(resolve => { late = resolve; }));
    const user = userEvent.setup();
    open();
    await user.selectOptions(screen.getByRole("combobox", { name: "طريقة الدفع" }), "network");
    expect(await screen.findByText("QA-000001")).toBeInTheDocument();
    await act(async () => late(history([{ ...row, _id: "old", number: "QA-OLD" }])));
    expect(screen.queryByText("QA-OLD")).not.toBeInTheDocument();
  });

  it("says when it failed instead of showing an empty day", async () => {
    vi.mocked(searchPosSales).mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    open();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/لا توجد فواتير/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "تحديث" }));
    expect(await screen.findByText("QA-000001")).toBeInTheDocument();
  });
});

describe("POS sales log: printing again", () => {
  it("prints a marked copy and records it on the invoice", async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "طباعة نسخة من QA-000001" }));
    expect(await screen.findByText(/نسخة — Copy/)).toBeInTheDocument();
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(recordPosReprint).toHaveBeenCalledExactlyOnceWith("sale", "sale-1");
  });

  it("still prints when recording fails, and says so", async () => {
    vi.mocked(recordPosReprint).mockRejectedValue(new Error("offline"));
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: "طباعة نسخة من QA-000001" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/الطباعة متسجلتش على QA-000001/)).toBeInTheDocument();
  });

  it("lists returns with their credit notes and reprints those too", async () => {
    vi.mocked(searchPosRefunds).mockResolvedValue({
      items: [refund], summary: { refundCount: 1, grossHalalas: 700 },
      pagination: { page: 1, limit: 25, total: 1, pages: 1 },
      range: { from: "2026-12-31", to: "2026-12-31" }, currentBusinessDate: "2026-12-31",
    });
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "المرتجعات" }));
    await user.click(await screen.findByRole("button", { name: "طباعة نسخة من QA-R-000001" }));
    await waitFor(() => expect(recordPosReprint).toHaveBeenCalledExactlyOnceWith("refund", "refund-1"));
  });
});

describe("POS sales log: returning an invoice", () => {
  const details = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole("button", { name: "تفاصيل QA-000001" }));
    return within(await screen.findByRole("dialog", { name: /فاتورة/ }));
  };
  it.each([
    ["a cashier on the same day", "same_day", "2026-12-31", "none", true],
    ["a cashier on an older day", "same_day", "2026-12-30", "none", false],
    ["an admin on an older day", "any_day", "2026-10-01", "partial", true],
    ["an admin on a fully returned invoice", "any_day", "2026-12-31", "full", false],
    ["a login without the permission", "none", "2026-12-31", "none", false],
  ] as const)("offers it only where the server allows it: %s", async (_who, refundScope, businessDate, refundStatus, allowed) => {
    vi.mocked(searchPosSales).mockResolvedValue(history([{ ...row, businessDate, refundStatus }], { refundScope }));
    const user = userEvent.setup();
    open();
    const dialog = await details(user);
    expect(Boolean(dialog.queryByRole("button", { name: "استرجاع" }))).toBe(allowed);
    expect(dialog.getByRole("button", { name: "طباعة نسخة" })).toBeEnabled();
  });

  it("tells the staff to hand back the money, then reopens the order for correction", async () => {
    const user = userEvent.setup();
    const onSale = open();
    const dialog = await details(user);
    await user.click(dialog.getByRole("button", { name: "استرجاع" }));
    await user.click(screen.getByRole("button", { name: "سجل المرتجع التجريبي" }));
    // The credit note opens over the log; close it to reach the next step.
    await user.keyboard("{Escape}");
    expect(await screen.findByText(/النظام مبيحوّلش فلوس/)).toBeInTheDocument();
    expect(searchPosSales).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "اعمل الطلب من جديد بعد التعديل" }));
    expect(onSale).toHaveBeenCalledOnce();
    expect(readPosCartDraft("synthetic-operator", catalog)?.lines)
      .toEqual([expect.objectContaining({ quantity: 2, product: expect.objectContaining({ id: product.id }) })]);
  });

  it("does not offer to redo this order when the recovered return was for another invoice", async () => {
    refundResult.current = { ...refund, invoiceId: "other" };
    const user = userEvent.setup();
    open();
    await user.click((await details(user)).getByRole("button", { name: "استرجاع" }));
    await user.click(screen.getByRole("button", { name: "سجل المرتجع التجريبي" }));
    await user.keyboard("{Escape}");
    await screen.findByText(/النظام مبيحوّلش فلوس/);
    expect(screen.queryByRole("button", { name: /اعمل الطلب من جديد/ })).not.toBeInTheDocument();
  });

  it("asks before replacing an open cart", async () => {
    const line = { id: cartLineId({ product, variant, addons: [] }), product, variant, addons: [], quantity: 5 };
    writePosCartDraft("synthetic-operator",
      { revision: 3, channel: "restaurant", serviceMode: "restaurant", lines: [line] });
    const user = userEvent.setup();
    const onSale = open();
    await user.click((await details(user)).getByRole("button", { name: "إعادة الطلب" }));
    expect(onSale).not.toHaveBeenCalled();
    expect(screen.getByText(/عندك طلب مفتوح/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "افتح الطلب" }));
    expect(onSale).toHaveBeenCalledOnce();
    expect(readPosCartDraft("synthetic-operator", catalog)?.lines[0].quantity).toBe(2);
  });

  it("names items that left the menu instead of dropping them silently", async () => {
    vi.mocked(searchPosSales).mockResolvedValue(history([{ ...row,
      lines: [...row.lines, { ...row.lines[0], id: "gone", productId: "gone", name: "صنف اتشال" }] }]));
    const user = userEvent.setup();
    open();
    await user.click((await details(user)).getByRole("button", { name: "إعادة الطلب" }));
    expect(await screen.findByText(/صنف اتشال/)).toBeInTheDocument();
  });
});
