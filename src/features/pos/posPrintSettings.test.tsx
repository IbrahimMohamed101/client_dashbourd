// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_PRINT_KEY, readAutoPrint, writeAutoPrint } from "./posPrintSettings";
import { PosInvoiceReceipt } from "./PosInvoiceReceipt";
import type { PosInvoice } from "./financialApi";

const invoice = {
  _id: "s1", number: "INV-1", sequence: 1, documentType: "SIMPLIFIED_TAX_INVOICE",
  publishedRevision: 1, channel: "restaurant", serviceMode: "restaurant",
  actor: { id: "a", name: "أحمد", email: "a@x.test", role: "cashier" },
  issuedAt: "2026-12-07T12:00:00.000Z", note: "", lines: [],
  totals: { beforeDiscountHalalas: 300, lineDiscountHalalas: 0, invoiceDiscountHalalas: 0,
    totalDiscountHalalas: 0, grossHalalas: 300, vatHalalas: 39, netHalalas: 261 },
  tender: { method: "network" }, externalOrderNumber: null, appPaymentStatus: null,
} as unknown as PosInvoice;

describe("POS auto-print", () => {
  beforeEach(() => { window.localStorage.clear(); vi.useFakeTimers(); window.print = vi.fn(); });
  afterEach(() => { vi.useRealTimers(); });

  it("defaults to off and persists per device", () => {
    expect(readAutoPrint()).toBe(false);
    expect(writeAutoPrint(true)).toBe(true);
    expect(window.localStorage.getItem(AUTO_PRINT_KEY)).toBe("1");
    expect(readAutoPrint()).toBe(true);
    writeAutoPrint(false);
    expect(readAutoPrint()).toBe(false);
  });

  it("prints once for a newly issued invoice when enabled", () => {
    render(<PosInvoiceReceipt invoice={invoice} justIssued autoPrint onClose={() => undefined} />);
    act(() => { vi.advanceTimersByTime(300); });
    expect(window.print).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /طلب جديد/ })).toBeInTheDocument();
  });

  it("never prints when disabled, or when re-opening an old invoice from history", () => {
    const first = render(<PosInvoiceReceipt invoice={invoice} justIssued onClose={() => undefined} />);
    act(() => { vi.advanceTimersByTime(300); });
    first.unmount();
    render(<PosInvoiceReceipt invoice={invoice} autoPrint onClose={() => undefined} />);
    act(() => { vi.advanceTimersByTime(300); });
    expect(window.print).not.toHaveBeenCalled();
  });
});
