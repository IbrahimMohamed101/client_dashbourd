// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PosRefundDialog } from "./PosRefundDialog";
import { REFUND_REASONS, refundDefaultMethod } from "./posRefundMethods";
import { listPosRefunds, recordPosRefund, type PosInvoice } from "./financialApi";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "synthetic-operator" } }),
}));
vi.mock("./financialApi", () => ({
  listPosRefunds: vi.fn(),
  recordPosRefund: vi.fn(), getPosRefund: vi.fn(),
  getPosOperation: vi.fn(), getActivePosOperation: vi.fn(), abandonPosOperation: vi.fn(),
}));
vi.mock("./PosInvoiceReceipt", () => ({
  PosInvoiceReceipt: () => <div data-testid="invoice-receipt" />,
  PosCreditNoteReceipt: () => <div data-testid="credit-note-receipt" />,
}));

const invoice = {
  _id: "synthetic-invoice", number: "QA-000001", sequence: 1, publishedRevision: 3,
  channel: "restaurant", serviceMode: "restaurant",
  actor: { id: "synthetic-operator", name: "اختبار", email: "qa@example.test", role: "cashier" },
  issuedAt: "2026-11-14T10:00:00Z", note: "synthetic-only",
  lines: [{ id: "line", parentLineId: null, kind: "product", productId: "water",
    variantId: "bottle", variantLabel: "عبوة", name: "مياه", quantity: 1,
    unitPriceHalalas: 700, beforeDiscountHalalas: 700, lineDiscountHalalas: 0,
    invoiceDiscountPartHalalas: 0, grossHalalas: 700,
    vatHalalas: 91, netHalalas: 609, discount: null }],
  totals: { beforeDiscountHalalas: 700, lineDiscountHalalas: 0,
    invoiceDiscountHalalas: 0, totalDiscountHalalas: 0,
    grossHalalas: 700, netHalalas: 609, vatHalalas: 91 },
  tender: { method: "network" },
  externalOrderNumber: null, appPaymentStatus: null,
} satisfies PosInvoice;

beforeEach(() => {
  vi.mocked(listPosRefunds).mockReset();
  vi.mocked(listPosRefunds).mockResolvedValue([]);
  sessionStorage.clear();
});
afterEach(cleanup);

describe("POS refund payment method defaults", () => {
  it.each([
    ["cash", "كاش"],
    ["network", "شبكة"],
    ["app_receivable", "خارجي"],
  ] as const)("defaults from original tender %s and allows operator override", async (tender, label) => {
    expect(refundDefaultMethod(tender)).toBe(
      tender === "app_receivable" ? "external" : tender,
    );
    const user = userEvent.setup();
    render(<PosRefundDialog invoice={{ ...invoice, tender: { method: tender } }}
      onClose={() => undefined} onRecorded={() => undefined} />);
    const dialog = screen.getByRole("dialog", { name: /مرتجع الفاتورة/ });
    expect(within(dialog).getByRole("button", { name: label }))
      .toHaveAttribute("aria-pressed", "true");
    await user.click(within(dialog).getByRole("button", { name: "شبكة" }));
    expect(within(dialog).getByRole("button", { name: "شبكة" }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("makes the cashier choose how a split invoice is refunded", async () => {
    expect(refundDefaultMethod("split")).toBeNull();
    const user = userEvent.setup();
    render(<PosRefundDialog invoice={{ ...invoice,
      tender: { method: "split", networkHalalas: 500, cashHalalas: 200 } }}
      onClose={() => undefined} onRecorded={() => undefined} />);
    const dialog = within(screen.getByRole("dialog", { name: /مرتجع الفاتورة/ }));
    for (const label of ["كاش", "شبكة", "خارجي"]) {
      expect(dialog.getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "false");
    }
    await user.type(dialog.getByRole("textbox", { name: "سبب المرتجع" }), "طلب العميل");
    const quantity = await dialog.findByRole("spinbutton", { name: /كمية مرتجع/ });
    await user.clear(quantity);
    await user.type(quantity, "1");
    expect(dialog.getByRole("button", { name: "تسجيل المرتجع" })).toBeDisabled();
    await user.click(dialog.getByRole("button", { name: "كاش" }));
    expect(dialog.getByRole("button", { name: "تسجيل المرتجع" })).toBeEnabled();
  });
});

describe("POS full return", () => {
  it("fills every remaining quantity and takes a ready-made reason in two presses", async () => {
    vi.mocked(listPosRefunds).mockResolvedValue([]);
    vi.mocked(recordPosRefund).mockResolvedValue({ _id: "refund" } as never);
    const user = userEvent.setup();
    const two = { ...invoice, lines: [{ ...invoice.lines[0], quantity: 3, grossHalalas: 2100 }] };
    render(<PosRefundDialog invoice={two} operatorId="synthetic-operator"
      onClose={() => undefined} onRecorded={() => undefined} />);
    await user.click(await screen.findByRole("button", { name: "استرجاع الفاتورة كاملة" }));
    expect(screen.getByRole("spinbutton", { name: /كمية مرتجع/ })).toHaveValue(3);
    await user.click(screen.getByRole("button", { name: REFUND_REASONS[0] }));
    await user.click(screen.getByRole("button", { name: "تسجيل المرتجع" }));
    await waitFor(() => expect(recordPosRefund).toHaveBeenCalledWith(
      expect.objectContaining({ reason: REFUND_REASONS[0], lines: [{ lineId: "line", quantity: 3 }] }),
      expect.anything(),
    ));
  });

  it("only offers what is left after an earlier partial return", async () => {
    vi.mocked(listPosRefunds).mockResolvedValue([{ lines: [{ lineId: "line", quantity: 1 }] }] as never);
    const user = userEvent.setup();
    render(<PosRefundDialog invoice={{ ...invoice, lines: [{ ...invoice.lines[0], quantity: 3 }] }}
      onClose={() => undefined} onRecorded={() => undefined} />);
    await user.click(await screen.findByRole("button", { name: "استرجاع كل المتبقي من الفاتورة" }));
    expect(screen.getByRole("spinbutton", { name: /كمية مرتجع/ })).toHaveValue(2);
  });
});
