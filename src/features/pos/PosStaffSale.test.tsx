// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PosWorkspace } from "./PosWorkspace";
import { PosRefundDialog } from "./PosRefundDialog";
import { StaffManagementPage } from "./StaffManagementPage";
import { validateFinancialQuote } from "./financialReview";
import { categories, previewProducts } from "./previewCatalog";
import type { PosFinanceQuote, PosFinanceQuoteRequest, PosInvoice } from "./financialApi";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/apis", () => ({ default: api }));
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

const memberId = "a".repeat(24);
const pick = { id: memberId, code: "7", name: "أحمد", jobTitle: "شيف", discountPercent: 50, mealsPerDay: 1,
  mealsToday: [] as object[], selfService: false };
const catalog = { revision: 1, categories: [...categories], products: previewProducts };

/** Prices the way the real server does, so the client's own consistency check runs too. */
function price(request: PosFinanceQuoteRequest): PosFinanceQuote {
  const lines = request.items.map((item, index) => {
    const product = previewProducts.find(p => p.id === item.productId)!;
    const variant = product.variants.find(v => v.id === item.variantId)!;
    const unit = variant.prices[request.channel]!;
    const before = unit * item.quantity;
    const off = !request.staff ? 0 : request.staff.freeMealItemIndex === index ? before
      : Math.floor((before * request.staff.discountPercent * 100 + 5000) / 10000);
    const gross = before - off, vat = Math.floor((gross * 30 + 115) / 230);
    return { id: "i" + index, parentLineId: null, kind: "product" as const, productId: product.id,
      variantId: variant.id, name: product.name, variantLabel: variant.label, quantity: item.quantity,
      unitPriceHalalas: unit, beforeDiscountHalalas: before, lineDiscountHalalas: off,
      invoiceDiscountPartHalalas: 0, grossHalalas: gross, vatHalalas: vat, netHalalas: gross - vat, discount: null };
  });
  const sum = (key: "beforeDiscountHalalas" | "lineDiscountHalalas" | "grossHalalas" | "vatHalalas" | "netHalalas") =>
    lines.reduce((total, line) => total + line[key], 0);
  const meal = request.staff?.freeMealItemIndex ?? null;
  return { revision: 1, channel: request.channel, currency: "SAR", lines, rounding: "HALF_UP_PER_LINE",
    vatRate: "15%", invoiceDiscount: null, kind: "STAGING_TEST_NON_TAX", note: "",
    totals: { beforeDiscountHalalas: sum("beforeDiscountHalalas"), lineDiscountHalalas: sum("lineDiscountHalalas"),
      invoiceDiscountHalalas: 0, totalDiscountHalalas: sum("lineDiscountHalalas"),
      grossHalalas: sum("grossHalalas"), vatHalalas: sum("vatHalalas"), netHalalas: sum("netHalalas") },
    ...(request.staff ? { staff: { memberId, code: "7", name: "أحمد", discountPercent: request.staff.discountPercent,
      freeMeal: meal === null ? null : { lineId: "i" + meal, name: lines[meal].name,
        variantLabel: lines[meal].variantLabel, valueHalalas: lines[meal].beforeDiscountHalalas } } } : {}) };
}
const wrap = (ui: React.ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const lastQuote = () => api.post.mock.calls.filter(([url]) => url.endsWith("/checkout/quote")).at(-1)![1] as PosFinanceQuoteRequest;

afterEach(cleanup);
beforeEach(() => {
  window.localStorage.clear(); window.sessionStorage.clear();
  vi.resetAllMocks();
  api.get.mockImplementation(async (url: string) => ({ data: { data:
    url.endsWith("/staff") ? { businessDate: "2026-12-28", members: [pick] } : [] } }));
  api.post.mockImplementation(async (url: string, body: PosFinanceQuoteRequest) => {
    if (url.endsWith("/checkout/quote")) return { data: { data: price(body) } };
    throw new Error("unexpected " + url);
  });
});
async function pickAhmed(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "موظف" }));
  await user.click(await screen.findByRole("button", { name: /أحمد/ }));
}
const addWater = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(within(screen.getByRole("region", { name: "كتالوج نقطة البيع" })).getByRole("button", { name: /مياه/ }));

it("names the member, takes one piece free and leaves the rest on the staff discount", async () => {
  const user = userEvent.setup();
  wrap(<PosWorkspace catalog={catalog} documentType="SIMPLIFIED_TAX_INVOICE" />);
  await addWater(user); await addWater(user);
  await pickAhmed(user);
  expect(screen.getByRole("status", { name: "بيع لموظف" })).toHaveTextContent("أحمد · خصم 50%");
  expect(screen.queryByRole("button", { name: /خصم على/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /وجبته المجانية/ }));
  await waitFor(() => expect(lastQuote().staff).toEqual({ memberId, discountPercent: 50, freeMealItemIndex: 0 }));
  expect(lastQuote().items.map(item => item.quantity)).toEqual([1, 1]);
  await waitFor(() => expect(screen.getByTestId("pos-total")).toHaveTextContent("1.50"));
});

it("records a free meal alone without asking for a payment method", async () => {
  const user = userEvent.setup();
  wrap(<PosWorkspace catalog={catalog} documentType="SIMPLIFIED_TAX_INVOICE" />);
  await addWater(user); await pickAhmed(user);
  await user.click(screen.getByRole("button", { name: /وجبته المجانية/ }));
  await waitFor(() => expect(screen.getByTestId("pos-total")).toHaveTextContent("0.00"));
  await user.click(screen.getByRole("button", { name: "تحصيل المبلغ" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.queryByRole("button", { name: "كاش" })).not.toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "تسجيل الوجبة المجانية" }));
  const sale = api.post.mock.calls.find(([url]) => url.endsWith("/sales"))![1];
  expect(sale.tender).toEqual({ method: "cash", receivedHalalas: 0 });
  expect(sale.staff.freeMealItemIndex).toBe(0);
});

it("offers no free meal once it is taken, and drops the member with the cart", async () => {
  api.get.mockResolvedValue({ data: { data: { businessDate: "2026-12-28", members: [{ ...pick,
    mealsToday: [{ at: "2026-12-28T10:20:00.000Z", invoiceNumber: "POS-1", name: "دجاج", variantLabel: "150" }] }] } } });
  const user = userEvent.setup();
  wrap(<PosWorkspace catalog={catalog} documentType="SIMPLIFIED_TAX_INVOICE" />);
  await addWater(user); await pickAhmed(user);
  expect(screen.getByRole("status", { name: "بيع لموظف" })).toHaveTextContent("أخد وجبة النهارده الساعة 1:20");
  expect(screen.queryByRole("button", { name: /وجبته المجانية/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "مسح السلة" }));
  expect(screen.queryByRole("status", { name: "بيع لموظف" })).not.toBeInTheDocument();
});

it("never sends the member on an app order", async () => {
  const user = userEvent.setup();
  wrap(<PosWorkspace catalog={catalog} documentType="SIMPLIFIED_TAX_INVOICE" />);
  await addWater(user); await pickAhmed(user);
  await user.click(screen.getByRole("button", { name: "Keeta" }));
  expect(screen.queryByRole("status", { name: "بيع لموظف" })).not.toBeInTheDocument();
  await waitFor(() => expect(lastQuote().channel).toBe("keeta"));
  expect(lastQuote().staff).toBeUndefined();
});

it("refuses a quote where the server ignored the staff benefit", () => {
  const plain: PosFinanceQuoteRequest = { revision: 1, channel: "restaurant",
    items: [{ productId: "water", variantId: "bottle", quantity: 1, addons: [] }] };
  const staffed = { ...plain, staff: { memberId, discountPercent: 50, freeMealItemIndex: null } };
  expect(validateFinancialQuote(staffed, price(staffed))).toBeNull();
  expect(validateFinancialQuote(staffed, price(plain))).toMatch(/خصم الموظف/);
});

it("lets only a manager cancel the free meal", async () => {
  const request: PosFinanceQuoteRequest = { revision: 1, channel: "restaurant",
    items: [{ productId: "water", variantId: "bottle", quantity: 1, addons: [] }],
    staff: { memberId, discountPercent: 50, freeMealItemIndex: 0 } };
  const invoice = { ...price(request), _id: "b".repeat(24), number: "POS-1",
    tender: { method: "cash" } } as unknown as PosInvoice;
  const dialog = (manager: boolean) =>
    <PosRefundDialog invoice={invoice} canReturnStaffMeal={manager} onClose={() => {}} onRecorded={() => {}} />;
  const view = render(dialog(false));
  expect(await screen.findByLabelText("كمية مرتجع مياه")).toBeDisabled();
  view.rerender(dialog(true));
  expect(screen.getByLabelText("كمية مرتجع مياه")).toBeEnabled();
});

it("admin page lists the month and saves a new member with the agreed defaults", async () => {
  const row = { id: memberId, code: "7", name: "أحمد", jobTitle: "شيف", isActive: true, invoiceCount: 3,
    paidHalalas: 5500, discountHalalas: 5500, mealCount: 2, mealValueHalalas: 4800 };
  api.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith("/manage")
    ? { members: [{ ...row, phone: null, discountPercent: 50, mealsPerDay: 1, dashboardUserId: null }], logins: [] }
    : { month: "2026-12", members: [row], totals: row } } }));
  api.post.mockResolvedValue({ data: { data: { ...row, name: "سارة" } } });
  const user = userEvent.setup();
  wrap(<StaffManagementPage />);
  expect(await screen.findByRole("row", { name: /أحمد/ })).toHaveTextContent("55.00");
  await user.click(screen.getByRole("button", { name: "إضافة موظف" }));
  await user.type(screen.getByLabelText("الاسم"), "سارة");
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "إضافة الموظف" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/dashboard/pos/staff", { name: "سارة",
    jobTitle: null, phone: null, discountPercent: 50, mealsPerDay: 1, dashboardUserId: null, isActive: true }));
});
