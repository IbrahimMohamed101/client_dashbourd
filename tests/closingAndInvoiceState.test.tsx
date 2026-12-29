// @vitest-environment jsdom
import { Suspense } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Route } from "../src/routes/_protected/daily-closing/index";
import { SubscriptionInvoiceDialog } from "../src/components/pages/subscriptions/invoice/SubscriptionInvoiceDialog";
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/apis", () => ({ default: api }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { role: "superadmin" } }),
}));
vi.mock("@/utils/ksaDate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/ksaDate")>()),
  getTodayKSADate: () => "2026-11-08",
}));
afterEach(cleanup);
beforeEach(() => vi.resetAllMocks());
function mount(element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const wrap = (ui: React.ReactElement) => (
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  );
  const result = render(wrap(element));
  return {
    client,
    ...result,
    changeView: (ui: React.ReactElement) => result.rerender(wrap(ui)),
  };
}
it("preserves hydrated closing values when editing one field and saving the draft", async () => {
  const view = {
    businessDate: "2026-10-31",
    status: "draft",
    closingVersion: "LEGACY_V1", calculationMode: "legacy_calculate_closing",
    requiresReason: false, reasonCodes: [],
    channels: {
      restaurantHalala: 10000,
      hungerstationHalala: 20000,
      keetaHalala: 30000,
      other: [],
    },
    collections: { cashHalala: 40000, cardHalala: 50000 },
    confirmedSubscriptionCount: null,
    discrepancyReason: "",
    notes: "ملاحظة صناعية",
    history: [],
    automatic: {
      count: 0,
      amountHalala: 0,
      cashHalala: 0,
      cardHalala: 0,
      moyasarHalala: 0,
      unknownHalala: 0,
      rows: [],
    },
    summary: {},
  };
  api.get.mockResolvedValue({ data: { data: view } });
  api.put.mockResolvedValue({ data: { data: view } });
  // Await the route's real split module before starting UI assertions.
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => {
    mount(
      <Suspense fallback={<div>Loading closing</div>}>
        <Page />
      </Suspense>
    );
  });
  await waitFor(() =>
    expect(screen.getByLabelText("مبيعات المطعم — يدوي")).toHaveValue(100)
  );
  fireEvent.change(screen.getByLabelText("مبيعات المطعم — يدوي"), {
    target: { value: "125.00" },
  });
  expect(screen.getByLabelText("مبيعات هنجرستيشن — يدوي")).toHaveValue(200);
  expect(screen.getByLabelText("مبيعات كيتا — يدوي")).toHaveValue(300);
  fireEvent.click(screen.getByRole("button", { name: /حفظ مسودة/ }));
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
  expect(api.put.mock.calls[0][1]).toMatchObject({
    channels: {
      restaurantHalala: 12500,
      hungerstationHalala: 20000,
      keetaHalala: 30000,
      other: [],
    },
    collections: { cashHalala: 40000, cardHalala: 50000 },
    notes: "ملاحظة صناعية",
  });
  expect(api.post).not.toHaveBeenCalled();
});
it("clears invoice errors between customers and removes closed invoice cache", async () => {
  api.get.mockRejectedValue(new Error("Synthetic invoice unavailable"));
  const ui = mount(
    <SubscriptionInvoiceDialog
      subscriptionId="sub-a"
      open
      onOpenChange={vi.fn()}
    />
  );
  await screen.findByText("Synthetic invoice unavailable");
  ui.changeView(
    <SubscriptionInvoiceDialog
      subscriptionId="sub-a"
      open={false}
      onOpenChange={vi.fn()}
    />
  );
  await waitFor(() =>
    expect(ui.client.getQueryCache().getAll()).toHaveLength(0)
  );
  let release: (value: unknown) => void = () => undefined;
  api.get.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      })
  );
  ui.changeView(
    <SubscriptionInvoiceDialog
      subscriptionId="sub-b"
      open
      onOpenChange={vi.fn()}
    />
  );
  expect(
    screen.queryByText("Synthetic invoice unavailable")
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(api.get).toHaveBeenLastCalledWith(
      "/api/dashboard/subscriptions/sub-b/invoice",
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  );
  ui.changeView(
    <SubscriptionInvoiceDialog
      subscriptionId="sub-b"
      open={false}
      onOpenChange={vi.fn()}
    />
  );
  release({ data: { data: null } });
});

it("shows a POS_V2 day read-only, with cash, network and Moyasar and no input fields", async () => {
  const amountDigits = (halalas: number) => new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(halalas / 100);
  const expected = {
    cashHalalas: 150965,
    networkHalalas: 335240,
    appReceivableHalalas: 7600,
    totalHalalas: 493805,
    moyasarHalalas: 162730,
    grandTotalHalalas: 656535,
  };
  const view = {
    businessDate: "2026-11-08",
    status: "draft",
    closingVersion: "POS_V2", calculationMode: "pos_expected_totals",
    requiresReason: true, reasonCodes: ["CASH_DIFFERENCE", "NETWORK_DIFFERENCE"],
    channels: {
      restaurantHalala: 990000,
      hungerstationHalala: 88000,
      keetaHalala: 77000,
      other: [],
    },
    collections: { cashHalala: 0, cardHalala: 0 },
    confirmedSubscriptionCount: null,
    discrepancyReason: "",
    notes: "",
    history: [],
    automatic: {
      count: 0, amountHalala: 12345, cashHalala: 1, cardHalala: 1,
      moyasarHalala: 0, unknownHalala: 0, rows: [],
    },
    summary: {},
    expectedTotals: {
      businessDate: "2026-11-08",
      pos: {
        invoiceCount: 13, refundCount: 2,
        grossHalalas: 68805, refundsHalalas: 5000, netHalalas: 63805,
        restaurantCashHalalas: 30965, restaurantNetworkHalalas: 25240,
        restaurantExternalRefundHalalas: 0,
        appReceivableByChannelHalalas: { hungerstation: 3600, keeta: 4000 },
        unresolvedRefundInvoiceCount: 0,
      },
      subscriptions: {
        paymentCount: 2, cashHalalas: 120000, visaHalalas: 310000,
      },
      online: { provider: "moyasar", paymentCount: 2, moyasarHalalas: 162730, byTypeHalalas: {} },
      expected,
    },
    reconciliation: {
      countedCashHalala: 0, countedNetworkHalala: 0,
      expectedCashHalala: expected.cashHalalas,
      expectedNetworkHalala: expected.networkHalalas,
      expectedAppReceivableHalala: expected.appReceivableHalalas,
      cashDifferenceHalala: -expected.cashHalalas,
      networkDifferenceHalala: -expected.networkHalalas,
      localDifferenceHalala: -(expected.cashHalalas + expected.networkHalalas),
    },
  };
  // The printed day sheet, computed once by the server and shown on screen as
  // it will print: sales and subscriptions with VAT, the counts, the payments.
  const receipt = {
    businessDate: "2026-11-08", currency: "SAR", status: "draft",
    closingVersion: "POS_V2", generatedBy: "system", automatic: true, frozen: false,
    money: { cashHalala: 150965, networkHalala: 335240, moyasarHalala: 162730,
      appReceivableHalala: 7600, counterTotalHalala: 493805, grandTotalHalala: 656535 },
    sheet: {
      sales: { exVatHalala: 55483, vatHalala: 8322, totalHalala: 63805,
        invoiceCount: 13, refundCount: 2 },
      subscriptions: { exVatHalala: 515417, vatHalala: 77313, totalHalala: 592730, count: 4 },
      combinedTotalHalala: 656535, otherOnlineHalala: 0, subscriptionRefundHalala: 0,
      grandTotalHalala: 656535, balanceHalala: 0,
      payments: { cashHalala: 150965, networkHalala: 335240, moyasarHalala: 162730,
        apps: [
          { id: "hungerstation", label: "هنجرستيشن", invoiceCount: 1, halala: 3600 },
          { id: "keeta", label: "كيتا", invoiceCount: 1, halala: 4000 },
        ],
        appsTotalHalala: 7600 },
    },
    pos: { invoiceCount: 13, refundCount: 2, grossHalalas: 68805, refundsHalalas: 5000,
      netHalalas: 63805, vatHalalas: 8322, channels: [] },
    subscriptions: { paymentCount: 2, cashHalalas: 120000, visaHalalas: 310000, refundsHalala: 0 },
    online: { provider: "moyasar", paymentCount: 2, moyasarHalalas: 162730, byTypeHalalas: {} },
    afterClosing: null, reasonCodes: [], submittedAt: null, approvedAt: null,
    printedAt: "2026-11-09T00:00:00.000Z",
  };
  api.get.mockImplementation(async (url: string) => ({
    data: { status: true, data: url.endsWith("/receipt") ? receipt : view },
  }));
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => {
    mount(<Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>);
  });
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    "/api/dashboard/daily-closings/2026-11-08"
  ));
  // The sheet reads in the order the owner asked for, and both halves of it
  // come to the same riyal.
  const money = await screen.findByLabelText("فلوس اليوم");
  await waitFor(() => expect(within(money).getByText("صافي المبيعات")).toBeInTheDocument());
  const sold = within(money).getByLabelText("المبيعات والاشتراكات");
  expect([...sold.querySelectorAll("th")].map(cell => cell.textContent)).toEqual([
    "صافي المبيعات", "القيمة المضافة", "إجمالي المبيعات",
    "صافي الاشتراكات", "القيمة المضافة", "إجمالي الاشتراكات",
    "الإجمالي للمبيعات والاشتراكات شامل القيمة المضافة",
    "عدد فواتير المبيعات", "عدد الاشتراكات",
  ]);
  expect(sold).toHaveTextContent(amountDigits(55483));  // net sales
  expect(sold).toHaveTextContent(amountDigits(8322));   // its VAT
  expect(sold).toHaveTextContent(amountDigits(592730)); // subscriptions with VAT
  expect(sold).toHaveTextContent(amountDigits(656535)); // everything together
  const paid = within(money).getByLabelText("المدفوعات");
  expect([...paid.querySelectorAll("th")].map(cell => cell.textContent)).toEqual([
    "المدفوعات", "الكاش", "الشبكة", "هنجرستيشن", "كيتا", "ميسر", "إجمالي المدفوعات",
  ]);
  expect(paid).toHaveTextContent(amountDigits(150965)); // cash
  expect(paid).toHaveTextContent(amountDigits(335240)); // network
  expect(paid).toHaveTextContent(amountDigits(162730)); // Moyasar
  expect(paid).toHaveTextContent(amountDigits(656535)); // and it balances
  // Cash + network + Moyasar: what is in hand or on its way to the bank.
  expect(money).toHaveTextContent(amountDigits(648935));

  const totals = screen.getByLabelText("التوقعات والتسوية المالية");
  expect(totals).toHaveTextContent(amountDigits(150965));
  expect(totals).toHaveTextContent(amountDigits(335240));
  expect(totals).toHaveTextContent(amountDigits(7600));
  expect(totals).toHaveTextContent(amountDigits(493805));

  const pos = screen.getByLabelText("مبيعات POS المحسوبة من النظام");
  expect(within(pos).getByText("عدد فواتير الكاشير")).toBeInTheDocument();
  expect(within(pos).getByText("13")).toBeInTheDocument();
  expect(pos).toHaveTextContent(amountDigits(63805));
  const apps = screen.getByLabelText("مستحقات التطبيقات من POS");
  expect(within(apps).getByText("هنجرستيشن")).toBeInTheDocument();
  expect(within(apps).getByText("كيتا")).toBeInTheDocument();
  expect(apps).toHaveTextContent(amountDigits(3600));
  expect(apps).toHaveTextContent(amountDigits(4000));
  const subscriptions = screen.getByLabelText("تحصيل الاشتراكات حسب طريقة الدفع");
  expect(subscriptions).toHaveTextContent(amountDigits(120000));
  expect(subscriptions).toHaveTextContent(amountDigits(310000));

  // The server owns every figure of a POS_V2 day and closes it at the cutoff,
  // so the page must not offer a single thing to type — not the POS-managed
  // channels, not the counted drawer, not the subscription count, not a reason.
  for (const label of ["مبيعات المطعم — يدوي", "مبيعات هنجرستيشن — يدوي", "مبيعات كيتا — يدوي",
    "المدفوع كاش", "المدفوع شبكة", "عدد الاشتراكات الجديدة المؤكد من الموظف",
    "سبب الفرق أو الملاحظة (مطلوب)", "ملاحظات الموظف"]) {
    expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
  }
  expect(screen.queryByRole("button", { name: /حفظ مسودة/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /حفظ وإرسال/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /إضافة تطبيق توصيل/ })).not.toBeInTheDocument();
  // Server review notes stay visible; they are just not editable here.
  expect(screen.getByLabelText("أسباب الفرق من السيرفر")).toHaveTextContent("فرق بين الكاش المعدود وكاش النظام");
  expect(screen.getByLabelText("أسباب الفرق من السيرفر")).toHaveTextContent("فرق بين الشبكة المعدودة والشبكة المسجلة");

  // Printing asks the server for the sheet instead of reusing the page state.
  api.get.mockClear();
  fireEvent.click(screen.getByRole("button", { name: /اطبع فاتورة التقفيلة/ }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(
    "/api/dashboard/daily-closings/2026-11-08/receipt"
  ));
  expect(api.put).not.toHaveBeenCalled();
});

it("does not silently use old local totals when expectedTotals is absent", async () => {
  api.get.mockResolvedValue({ data: { data: {
    businessDate: "2026-11-08",
    status: "new",
    closingVersion: "POS_V2", calculationMode: "pos_expected_totals",
    requiresReason: false, reasonCodes: [],
    channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0, other: [] },
    collections: { cashHalala: 0, cardHalala: 0 },
    confirmedSubscriptionCount: null,
    discrepancyReason: "",
    notes: "",
    history: [],
    automatic: { count: 0, amountHalala: 0, cashHalala: 0, cardHalala: 0, moyasarHalala: 0, unknownHalala: 0, rows: [] },
    summary: {},
  } } });
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => mount(<Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>));
  await waitFor(() => expect(screen.getAllByRole("alert").some(
    element => element.textContent?.includes("expectedTotals")
  )).toBe(true));
  // There is nothing to submit on a POS_V2 day, and with no server totals there
  // is nothing to print either — the page must not offer a figure it does not have.
  expect(screen.queryByRole("button", { name: /حفظ وإرسال/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /اطبع فاتورة التقفيلة/ })).toBeDisabled();
});

it("lets an admin switch the day to cashier invoices and then lists every channel", async () => {
  const sar = (halalas: number) => new Intl.NumberFormat("ar-SA", {
    minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(halalas / 100);
  const channels = [
    { id: "restaurant", label: "المطعم", invoiceCount: 3, grossHalalas: 10800, refundCount: 1, refundsHalalas: 500, netHalalas: 10300 },
    { id: "jahez", label: "جاهز", invoiceCount: 1, grossHalalas: 2500, refundCount: 0, refundsHalalas: 0, netHalalas: 2500 },
  ];
  const base = {
    businessDate: "2026-11-08", status: "new", requiresReason: false, reasonCodes: [],
    channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0, other: [] },
    collections: { cashHalala: 0, cardHalala: 0 },
    confirmedSubscriptionCount: null, discrepancyReason: "", notes: "", history: [],
    automatic: { count: 1, amountHalala: 50000, cashHalala: 50000, cardHalala: 0, moyasarHalala: 0, unknownHalala: 0, rows: [
      { paymentId: "p1", subscriptionId: "s1", customerName: "عميل تجريبي", amountHalala: 50000, method: "cash",
        paymentTypeLabelAr: "تفعيل اشتراك", paidAt: "2026-11-08T11:07:30.000Z" },
      { paymentId: "p2", subscriptionId: null, amountHalala: 100, method: "card" },
    ] },
    summary: {},
    expectedTotals: {
      businessDate: "2026-11-08",
      pos: { invoiceCount: 4, refundCount: 1, grossHalalas: 13300, refundsHalalas: 500, netHalalas: 12800,
        restaurantCashHalalas: 10300, restaurantNetworkHalalas: 0, restaurantExternalRefundHalalas: 0,
        appReceivableByChannelHalalas: { jahez: 2500 }, unresolvedRefundInvoiceCount: 0, channels },
      subscriptions: { paymentCount: 0, cashHalalas: 0, visaHalalas: 0 },
      expected: { cashHalalas: 10300, networkHalalas: 0, appReceivableHalalas: 2500, totalHalalas: 12800 },
    },
  };
  const manual = { ...base, closingVersion: "LEGACY_V1", posActivation: { available: true, code: null, message: null } };
  const automatic = { ...base, closingVersion: "POS_V2",
    posAfterClosing: { invoiceCount: 2, refundCount: 0, netHalalas: 1200 }, status: "submitted" };
  api.get.mockResolvedValue({ data: { data: manual } });
  api.post.mockImplementation(async () => {
    api.get.mockResolvedValue({ data: { data: automatic } });
    return { data: { data: automatic } };
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => { mount(<Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>); });
  // 11:07 UTC is 2:07 PM in Riyadh, whatever the device's own time zone is.
  const times = within(await screen.findByRole("list", { name: "اشتراكات اليوم بالساعة" })).getAllByRole("listitem");
  expect(times[0]).toHaveTextContent("عميل تجريبي");
  expect(times[0]).toHaveTextContent(/٢:٠٧\s*م/);
  expect(times[1]).toHaveTextContent("الوقت غير مسجل");
  const button = await screen.findByRole("button", { name: "تفعيل التقفيل التلقائي" });
  expect(screen.getByLabelText("مبيعات هنجرستيشن — يدوي")).toBeInTheDocument();
  fireEvent.click(button);
  expect(api.post).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByLabelText("مبيعات هنجرستيشن — يدوي")).not.toBeInTheDocument());
  expect(api.post).toHaveBeenCalledWith("/api/dashboard/daily-closings/2026-11-08/activate-pos", {});
  expect(screen.queryByRole("button", { name: "تفعيل التقفيل التلقائي" })).not.toBeInTheDocument();
  const table = screen.getByRole("table", { name: "مبيعات كل قناة من الكاشير" });
  const jahez = within(table).getByRole("rowheader", { name: "جاهز" }).closest("tr")!;
  expect(jahez).toHaveTextContent(sar(2500));
  expect(within(table).getByRole("rowheader", { name: "المطعم" }).closest("tr")).toHaveTextContent(sar(10300));
  expect(within(screen.getByLabelText("مستحقات التطبيقات من POS")).getByText("جاهز")).toBeInTheDocument();
  expect(screen.getByText(/بعد إرسال التقفيلة اتسجّل/)).toHaveTextContent(sar(1200));
  expect(screen.queryByText(/LEGACY_V1|POS_V2/)).not.toBeInTheDocument();
  confirm.mockRestore();
});

it("lets an admin close a day the scheduler missed, and never an open one", async () => {
  const base = {
    businessDate: "2026-12-27", status: "new",
    closingVersion: "POS_V2", calculationMode: "pos_expected_totals",
    requiresReason: false, reasonCodes: [],
    channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0, other: [] },
    collections: { cashHalala: 0, cardHalala: 0 },
    confirmedSubscriptionCount: null, discrepancyReason: "", notes: "", history: [],
    automatic: { count: 0, amountHalala: 0, cashHalala: 0, cardHalala: 0,
      moyasarHalala: 309440, unknownHalala: 0, rows: [] },
    summary: {},
    businessDayBounds: { businessDate: "2026-12-27", start: "2026-12-26T21:00:00.000Z",
      end: "2026-12-27T21:00:00.000Z", timezone: "Asia/Riyadh", cutoff: "00:00" },
    expectedTotals: {
      businessDate: "2026-12-27",
      pos: { invoiceCount: 72, refundCount: 0, grossHalalas: 282000, refundsHalalas: 0,
        netHalalas: 282000, restaurantCashHalalas: 12900, restaurantNetworkHalalas: 172600,
        restaurantExternalRefundHalalas: 0,
        appReceivableByChannelHalalas: { keeta: 96500 }, unresolvedRefundInvoiceCount: 0 },
      subscriptions: { paymentCount: 3, cashHalalas: 0, visaHalalas: 142635 },
      online: { provider: "moyasar", paymentCount: 2, moyasarHalalas: 309440, byTypeHalalas: {} },
      expected: { cashHalalas: 12900, networkHalalas: 315235, appReceivableHalalas: 96500,
        totalHalalas: 424635, moyasarHalalas: 309440, grandTotalHalalas: 734075 },
    },
  };
  // The day already ended, so recovery is offered.
  api.get.mockResolvedValue({ data: { status: true, data: { ...base, businessDayEnded: true } } });
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => {
    mount(<Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>);
  });
  const closeNow = await screen.findByRole("button", { name: "اقفل اليوم ده دلوقتي" });

  // Confirmation is required before anything is written.
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  fireEvent.click(closeNow);
  expect(api.post).not.toHaveBeenCalled();

  confirm.mockReturnValue(true);
  api.post.mockResolvedValue({ data: { data: {
    ...base, status: "submitted", businessDayEnded: true,
    generatedBy: "system", automaticClosing: true,
  } } });
  fireEvent.click(closeNow);
  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    "/api/dashboard/daily-closings/2026-12-27/auto-close", {}
  ));
  // Once closed, there is nothing left to recover.
  await waitFor(() => expect(
    screen.queryByRole("button", { name: "اقفل اليوم ده دلوقتي" })
  ).not.toBeInTheDocument());
  confirm.mockRestore();
});

it("does not offer to close a business day that has not ended yet", async () => {
  api.get.mockResolvedValue({ data: { status: true, data: {
    businessDate: "2026-12-28", status: "new",
    closingVersion: "POS_V2", calculationMode: "pos_expected_totals",
    requiresReason: false, reasonCodes: [],
    channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0, other: [] },
    collections: { cashHalala: 0, cardHalala: 0 },
    confirmedSubscriptionCount: null, discrepancyReason: "", notes: "", history: [],
    automatic: { count: 0, amountHalala: 0, cashHalala: 0, cardHalala: 0,
      moyasarHalala: 0, unknownHalala: 0, rows: [] },
    summary: {},
    businessDayEnded: false,
    expectedTotals: {
      businessDate: "2026-12-28",
      pos: { invoiceCount: 41, refundCount: 0, grossHalalas: 166600, refundsHalalas: 0,
        netHalalas: 166600, restaurantCashHalalas: 11250, restaurantNetworkHalalas: 112100,
        restaurantExternalRefundHalalas: 0,
        appReceivableByChannelHalalas: { hungerstation: 43250 }, unresolvedRefundInvoiceCount: 0 },
      subscriptions: { paymentCount: 0, cashHalalas: 0, visaHalalas: 0 },
      online: { provider: "moyasar", paymentCount: 2, moyasarHalalas: 162730, byTypeHalalas: {} },
      expected: { cashHalalas: 11250, networkHalalas: 112100, appReceivableHalalas: 43250,
        totalHalalas: 166600, moyasarHalalas: 162730, grandTotalHalalas: 329330 },
    },
  } } });
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => {
    mount(<Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>);
  });
  // The running day shows its money, but closing it early would hide the rest of it.
  await screen.findByLabelText("فلوس اليوم");
  expect(screen.queryByRole("button", { name: "اقفل اليوم ده دلوقتي" })).not.toBeInTheDocument();
});
