// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PosFinancialCheckout } from "./PosFinancialCheckout";
import { issuePosSale, type PosFinanceQuote, type PosFinanceQuoteRequest, type PosInvoice } from "./financialApi";

vi.mock("./financialApi", () => ({
  issuePosSale: vi.fn(),
  abandonPosOperation: vi.fn(),
  getPosOperation: vi.fn(),
  getActivePosOperation: vi.fn(),
  getPosSale: vi.fn(),
}));

const request: PosFinanceQuoteRequest = {
  revision: 1, channel: "restaurant", invoiceDiscount: null,
  items: [{ productId: "water", variantId: "bottle", quantity: 1, discount: null, addons: [] }],
};
const quote: PosFinanceQuote = {
  revision: 1, channel: "restaurant", currency: "SAR",
  lines: [{
    id: "i0", parentLineId: null, kind: "product", productId: "water", variantId: "bottle",
    name: "مياه", variantLabel: "عبوة", quantity: 1, unitPriceHalalas: 5700,
    beforeDiscountHalalas: 5700, lineDiscountHalalas: 0, invoiceDiscountPartHalalas: 0,
    grossHalalas: 5700, vatHalalas: 743, netHalalas: 4957, discount: null,
  }],
  totals: {
    beforeDiscountHalalas: 5700, lineDiscountHalalas: 0, invoiceDiscountHalalas: 0,
    totalDiscountHalalas: 0, grossHalalas: 5700, vatHalalas: 743, netHalalas: 4957,
  },
  rounding: "HALF_UP_PER_LINE", vatRate: "15%", invoiceDiscount: null,
  kind: "STAGING_TEST_NON_TAX", note: "",
};

function renderCheckout(channel = "restaurant") {
  const onSale = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PosFinancialCheckout quote={{ ...quote, channel }} request={{ ...request, channel }}
        channelName={channel === "restaurant" ? "المطعم" : "Keeta"} documentType="SIMPLIFIED_TAX_INVOICE"
        externalOrderNumber="" externalPaymentStatus="paid" operatorId="op1"
        onClose={() => undefined} onSale={onSale} />
    </QueryClientProvider>
  );
  return { dialog: within(screen.getByRole("dialog")), onSale };
}

describe("POS payment dialog — explicit tender", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.mocked(issuePosSale).mockReset();
  });

  it("opens with no payment method selected and the confirm button locked", () => {
    const { dialog } = renderCheckout();
    expect(dialog.getByRole("button", { name: "كاش" })).toHaveAttribute("aria-pressed", "false");
    expect(dialog.getByRole("button", { name: "شبكة" })).toHaveAttribute("aria-pressed", "false");
    expect(dialog.queryByRole("textbox", { name: "المبلغ النقدي المستلم" })).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "اختار كاش أو شبكة أولًا" })).toBeDisabled();
  });

  it("does not pre-fill the cash amount; confirm unlocks only once enough cash is entered", async () => {
    const user = userEvent.setup();
    const { dialog } = renderCheckout();
    await user.click(dialog.getByRole("button", { name: "كاش" }));
    const received = dialog.getByRole("textbox", { name: "المبلغ النقدي المستلم" });
    expect(received).toHaveValue("");
    const confirm = dialog.getByRole("button", { name: /تأكيد استلام الكاش/ });
    expect(confirm).toBeDisabled();
    await user.type(received, "50");
    expect(dialog.getByRole("alert")).toHaveTextContent("أقل من المطلوب");
    expect(confirm).toBeDisabled();
    await user.click(dialog.getByRole("button", { name: "100" }));
    expect(confirm).toBeEnabled();
    expect(dialog.getByText("الباقي للعميل").parentElement).toHaveTextContent("43.00");
  });

  it("records network only after network is chosen, with no cash amount", async () => {
    const user = userEvent.setup();
    vi.mocked(issuePosSale).mockResolvedValue({ _id: "s1" } as PosInvoice);
    const { dialog, onSale } = renderCheckout();
    await user.click(dialog.getByRole("button", { name: "شبكة" }));
    await user.click(dialog.getByRole("button", { name: /تأكيد الدفع بالشبكة/ }));
    expect(issuePosSale).toHaveBeenCalledOnce();
    expect(vi.mocked(issuePosSale).mock.calls[0][0].tender).toEqual({ method: "network" });
    expect(onSale).toHaveBeenCalledOnce();
  });

  it("splits the total: typing either part fills in the other", async () => {
    const user = userEvent.setup();
    vi.mocked(issuePosSale).mockResolvedValue({ _id: "s1" } as PosInvoice);
    const { dialog } = renderCheckout();
    await user.click(dialog.getByRole("button", { name: "كاش + شبكة" }));
    const network = dialog.getByRole("textbox", { name: "المبلغ المدفوع بالشبكة" });
    const cash = dialog.getByRole("textbox", { name: "المبلغ المدفوع كاش" });
    expect(network).toHaveValue("");
    expect(dialog.getByRole("button", { name: "اكتب مبلغ الشبكة أو الكاش" })).toBeDisabled();
    await user.type(network, "57");
    expect(cash).toHaveValue("");
    expect(dialog.getByRole("alert")).toHaveTextContent("أقل من");
    await user.clear(cash);
    await user.type(cash, "20.50");
    expect(network).toHaveValue("36.50");
    await user.clear(network);
    await user.type(network, "40");
    expect(cash).toHaveValue("17.00");
    await user.click(dialog.getByRole("button", { name: /تأكيد كاش \+ شبكة · .*57\.00/ }));
    expect(vi.mocked(issuePosSale).mock.calls[0][0].tender)
      .toEqual({ method: "split", networkHalalas: 4000, receivedHalalas: 1700 });
  });

  it("split payment works out the change on the cash part only", async () => {
    const user = userEvent.setup();
    vi.mocked(issuePosSale).mockResolvedValue({ _id: "s1" } as PosInvoice);
    const { dialog } = renderCheckout();
    await user.click(dialog.getByRole("button", { name: "كاش + شبكة" }));
    await user.type(dialog.getByRole("textbox", { name: "المبلغ المدفوع بالشبكة" }), "40");
    const received = dialog.getByRole("textbox", { name: "الكاش المستلم في الدفع المقسوم" });
    await user.type(received, "10");
    expect(dialog.getByRole("button", { name: /تأكيد كاش \+ شبكة/ })).toBeDisabled();
    await user.clear(received);
    await user.type(received, "20");
    expect(dialog.getByText("الباقي للعميل").parentElement).toHaveTextContent("3.00");
    await user.click(dialog.getByRole("button", { name: /تأكيد كاش \+ شبكة/ }));
    expect(vi.mocked(issuePosSale).mock.calls[0][0].tender)
      .toEqual({ method: "split", networkHalalas: 4000, receivedHalalas: 2000 });
  });

  it("delivery-app orders need no tender choice", () => {
    const { dialog } = renderCheckout("keeta");
    expect(dialog.queryByRole("button", { name: "كاش" })).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "سجّل الطلب على Keeta" })).toBeEnabled();
  });
});
