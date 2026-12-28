import { describe, expect, it } from "vitest";
import {
  buildReceiptHtml, collectedHalala, receiptLines, receiptSar, type ClosingReceipt,
} from "./closingReceipt";

// Mirrors the real 2026-12-28 production day: 41 cashier invoices worth
// 166,600 halalas plus 162,730 halalas collected through Moyasar.
const receipt = (overrides: Partial<ClosingReceipt> = {}): ClosingReceipt => ({
  businessDate: "2026-12-28",
  currency: "SAR",
  status: "submitted",
  closingVersion: "POS_V2",
  generatedBy: "system",
  automatic: true,
  frozen: true,
  period: { start: "2026-12-27T21:00:00.000Z", end: "2026-12-28T21:00:00.000Z",
    timezone: "Asia/Riyadh", cutoff: "00:00" },
  money: { cashHalala: 11250, networkHalala: 112100, moyasarHalala: 162730,
    appReceivableHalala: 43250, counterTotalHalala: 166600, grandTotalHalala: 329330 },
  pos: { invoiceCount: 41, refundCount: 0, grossHalalas: 166600, refundsHalalas: 0,
    netHalalas: 166600, vatHalalas: 21730, channels: [
      { id: "restaurant", label: "المطعم", invoiceCount: 38, grossHalalas: 123350,
        refundsHalalas: 0, netHalalas: 123350 },
      { id: "hungerstation", label: "هنجرستيشن", invoiceCount: 3, grossHalalas: 43250,
        refundsHalalas: 0, netHalalas: 43250 },
    ] },
  subscriptions: { paymentCount: 0, cashHalalas: 0, visaHalalas: 0, refundsHalala: 0 },
  online: { provider: "moyasar", paymentCount: 2, moyasarHalalas: 162730, byTypeHalalas: {} },
  afterClosing: null,
  reasonCodes: [],
  submittedAt: "2026-12-28T21:00:05.000Z",
  approvedAt: null,
  printedAt: "2026-12-28T21:10:00.000Z",
  ...overrides,
});

describe("closing receipt", () => {
  it("lists the day's money grouped by how it arrived", () => {
    expect(receiptLines(receipt()).map(line => [line.label, line.halala])).toEqual([
      ["كاش في الدرج", 11250],
      ["شبكة (جهاز نقاط البيع)", 112100],
      ["ميسر (دفع أونلاين)", 162730],
      ["مستحق على التطبيقات", 43250],
      ["إجمالي اللي دخل النهارده", 329330],
    ]);
    expect(receiptLines(receipt()).at(-1)?.emphasis).toBe(true);
  });

  it("counts cash, network and Moyasar as collected, but never app receivables", () => {
    // 112.50 + 1,121.00 + 1,627.30 — the 432.50 the apps owe is not money in hand.
    expect(collectedHalala(receipt())).toBe(286080);
  });

  it("formats halalas as two-decimal riyals", () => {
    expect(receiptSar(166600)).toBe(receiptSar(166600));
    expect(receiptSar(0)).toMatch(/٠/u);
    expect(receiptSar(100)).not.toEqual(receiptSar(10000));
  });

  it("prints a standalone document carrying every figure", () => {
    const html = buildReceiptHtml(receipt());
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("2026-12-28");
    expect(html).toContain("كاش في الدرج");
    expect(html).toContain("ميسر (دفع أونلاين)");
    expect(html).toContain(receiptSar(329330));
    expect(html).toContain("تقفيلة تلقائية");
    expect(html).toContain("هنجرستيشن");
    // No warning when nothing was recorded after the closing froze.
    expect(html).not.toContain("اتسجّل بعد التقفيلة");
  });

  it("warns on the printed sheet about sales recorded after the closing froze", () => {
    const html = buildReceiptHtml(receipt({
      afterClosing: { invoiceCount: 41, refundCount: 0, netHalalas: 166600 },
    }));
    expect(html).toContain("اتسجّل بعد التقفيلة");
    expect(html).toContain("41");
  });

  it("escapes channel names instead of letting them inject markup", () => {
    const html = buildReceiptHtml(receipt({
      pos: { ...receipt().pos, channels: [
        { id: "x", label: "<script>alert(1)</script>", invoiceCount: 1,
          grossHalalas: 100, refundsHalalas: 0, netHalalas: 100 },
      ] },
    }));
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("says plainly when a closing was typed by a person", () => {
    const html = buildReceiptHtml(receipt({ automatic: false, generatedBy: "cashier" }));
    expect(html).toContain("تقفيلة بإدخال الموظف");
  });
});
