// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { PosInvoiceReceipt } from "./PosInvoiceReceipt";
import type { PosInvoice } from "./financialApi";

const invoice = {
  _id: "invoice", number: "TST-0001", sequence: 1, publishedRevision: 1,
  channel: "restaurant", serviceMode: "restaurant",
  actor: { id: "cashier", name: "Test", email: "synthetic@example.test", role: "cashier" },
  externalOrderNumber: null, appPaymentStatus: null,
  issuedAt: "2026-11-14T00:00:00Z", note: "test",
  lines: [], totals: {
    beforeDiscountHalalas: 500, lineDiscountHalalas: 0,
    invoiceDiscountHalalas: 0, totalDiscountHalalas: 0,
    grossHalalas: 500, netHalalas: 435, vatHalalas: 65,
  }, tender: { method: "network" },
} satisfies PosInvoice;

describe("POS split payment receipt", () => {
  it("prints both amounts and shows the change on the cash part", () => {
    render(<PosInvoiceReceipt justIssued onClose={() => undefined} invoice={{ ...invoice,
      tender: { method: "split", networkHalalas: 300, cashHalalas: 200, receivedHalalas: 250, changeHalalas: 50 } }} />);
    expect(screen.getByText(/طريقة الدفع/)).toHaveTextContent(/شبكة .*3\.00.* \+ كاش .*2\.00/);
    expect(screen.getByText("الباقي للعميل").parentElement).toHaveTextContent("0.50");
  });
});

describe("POS historical receipt service mode compatibility", () => {
  for (const [serviceMode, label] of [
    ["dine-in", "محلي"], ["takeaway", "سفري"], ["delivery", "توصيل"],
  ]) {
    it(`preserves legacy ${serviceMode} receipt label`, () => {
      render(<PosInvoiceReceipt invoice={{ ...invoice, serviceMode }} onClose={() => undefined} />);
      expect(screen.getByText(`نوع الطلب: ${label}`)).toBeInTheDocument();
      cleanup();
    });
  }
  it("does not display service mode for new restaurant invoices", () => {
    render(<PosInvoiceReceipt invoice={invoice} onClose={() => undefined} />);
    expect(screen.queryByText(/نوع الطلب/)).not.toBeInTheDocument();
    cleanup();
  });
});

describe("POS receipt channel labels", () => {
  it("translates Jahez when no published catalog entry exists", () => {
    render(<PosInvoiceReceipt invoice={{ ...invoice, channel: "jahez" }} onClose={() => undefined} />);
    expect(screen.getByText("قناة البيع: جاهز")).toBeInTheDocument();
    cleanup();
  });
  it("uses a published custom label over fallback on historical receipts", () => {
    render(<PosInvoiceReceipt invoice={{ ...invoice, channel: "jahez" }}
      channels={[{ id: "jahez", label: "جاهز - جدة" }]} onClose={() => undefined} />);
    expect(screen.getByText("قناة البيع: جاهز - جدة")).toBeInTheDocument();
    cleanup();
  });
});

describe("POS receipt printing", () => {
  it("prints a copy mounted on <body>, outside the translated dialog", async () => {
    const printed: Array<{ hostParentIsBody: boolean; hostHasReceiptContent: boolean; sizesPage: boolean }> = [];
    const print = vi.fn(() => {
      const host = document.getElementById("pos-print-host");
      printed.push({
        hostParentIsBody: host?.parentElement === document.body,
        hostHasReceiptContent: !!host?.textContent?.includes("الإجمالي شامل الضريبة"),
        sizesPage: [...document.querySelectorAll("style")].some((style) =>
          /@page\s*{[^}]*size/.test(style.textContent ?? "")),
      });
    });
    vi.stubGlobal("print", print);

    render(<PosInvoiceReceipt invoice={invoice} onClose={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: /طباعة/ }));

    // The receipt must be printed from a copy attached directly to <body>:
    // inside the dialog it inherits an un-overridable `translate`, which puts
    // it off the page and prints blank paper.
    expect(print).toHaveBeenCalledTimes(1);
    // A page sized to the receipt gets centered on longer driver paper, which
    // feeds centimetres of blank paper before the first line.
    expect(printed).toEqual([{ hostParentIsBody: true, hostHasReceiptContent: true, sizesPage: false }]);

    // ...and the copy must not be left behind in the live DOM afterwards.
    window.dispatchEvent(new Event("afterprint"));
    expect(document.getElementById("pos-print-host")).toBeNull();

    vi.unstubAllGlobals();
    cleanup();
  });
});
