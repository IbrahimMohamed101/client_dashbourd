import { describe, expect, it } from "vitest";
import {
  buildReceiptHtml, collectedHalala, receiptSar, sheetCountLines, sheetPaymentLines,
  sheetSalesLines, type ClosingReceipt, type ClosingReceiptSheet,
} from "./closingReceipt";

// The real 2026-12-28 production day, as the server computed it: 100 cashier
// invoices worth 4,194.00 (546.95 VAT), four Moyasar subscriptions worth
// 3,224.00 (420.52 VAT), 7,418.00 in total.
const sheet = (overrides: Partial<ClosingReceiptSheet> = {}): ClosingReceiptSheet => ({
  sales: { exVatHalala: 364705, vatHalala: 54695, totalHalala: 419400,
    invoiceCount: 100, refundCount: 0 },
  subscriptions: { exVatHalala: 280348, vatHalala: 42052, totalHalala: 322400, count: 4 },
  combinedTotalHalala: 741800,
  otherOnlineHalala: 0,
  subscriptionRefundHalala: 0,
  grandTotalHalala: 741800,
  balanceHalala: 0,
  payments: {
    cashHalala: 17650, networkHalala: 287400, moyasarHalala: 322400,
    apps: [
      { id: "hungerstation", label: "هنجر ستيشن", invoiceCount: 7, halala: 37900 },
      { id: "jahez", label: "جاهز", invoiceCount: 3, halala: 31000 },
      { id: "keeta", label: "كيتا", invoiceCount: 9, halala: 45450 },
    ],
    appsTotalHalala: 114350,
  },
  ...overrides,
});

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
  money: { cashHalala: 17650, networkHalala: 287400, moyasarHalala: 322400,
    appReceivableHalala: 114350, counterTotalHalala: 419400, grandTotalHalala: 741800 },
  sheet: sheet(),
  pos: { invoiceCount: 100, refundCount: 0, grossHalalas: 419400, refundsHalalas: 0,
    netHalalas: 419400, vatHalalas: 54695, channels: [
      { id: "restaurant", label: "المطعم", invoiceCount: 81, grossHalalas: 305050,
        refundsHalalas: 0, netHalalas: 305050 },
      { id: "hungerstation", label: "هنجر ستيشن", invoiceCount: 7, grossHalalas: 37900,
        refundsHalalas: 0, netHalalas: 37900 },
    ] },
  subscriptions: { paymentCount: 0, cashHalalas: 0, visaHalalas: 0, refundsHalala: 0 },
  online: { provider: "moyasar", paymentCount: 4, moyasarHalalas: 322400, byTypeHalalas: {} },
  afterClosing: null,
  reasonCodes: [],
  submittedAt: "2026-12-28T21:00:05.000Z",
  approvedAt: null,
  printedAt: "2026-12-28T21:10:00.000Z",
  ...overrides,
});

describe("closing receipt", () => {
  it("lists what was sold in the order the owner asked for", () => {
    expect(sheetSalesLines(sheet()).map(line => [line.label, line.halala])).toEqual([
      ["صافي المبيعات", 364705],
      ["القيمة المضافة", 54695],
      ["إجمالي المبيعات", 419400],
      ["صافي الاشتراكات", 280348],
      ["القيمة المضافة", 42052],
      ["إجمالي الاشتراكات", 322400],
      ["الإجمالي للمبيعات والاشتراكات شامل القيمة المضافة", 741800],
    ]);
    expect(sheetSalesLines(sheet()).at(-1)?.emphasis).toBe(true);
  });

  it("adds net and VAT back to each total exactly", () => {
    const lines = sheetSalesLines(sheet());
    expect(lines[0].halala! + lines[1].halala!).toBe(lines[2].halala);
    expect(lines[3].halala! + lines[4].halala!).toBe(lines[5].halala);
    expect(lines[2].halala! + lines[5].halala!).toBe(lines.at(-1)!.halala);
  });

  it("reports both counts", () => {
    expect(sheetCountLines(sheet()).map(line => [line.label, line.count])).toEqual([
      ["عدد فواتير المبيعات", 100],
      ["عدد الاشتراكات", 4],
    ]);
  });

  it("names every delivery app that sold, between the network and Moyasar", () => {
    expect(sheetPaymentLines(sheet()).map(line => [line.label, line.halala])).toEqual([
      ["الكاش", 17650],
      ["الشبكة", 287400],
      ["هنجر ستيشن", 37900],
      ["جاهز", 31000],
      ["كيتا", 45450],
      ["ميسر", 322400],
      ["إجمالي المدفوعات", 741800],
    ]);
  });

  it("makes the payments add up to the same riyal as what was sold", () => {
    const sold = sheetSalesLines(sheet()).at(-1)!.halala;
    const paid = sheetPaymentLines(sheet()).at(-1)!.halala;
    expect(paid).toBe(sold);
  });

  it("names gateway money that bought no subscription so the sheet still adds up", () => {
    const withOther = sheet({
      otherOnlineHalala: 8200,
      grandTotalHalala: 750000,
      payments: { ...sheet().payments, moyasarHalala: 330600 },
    });
    const lines = sheetSalesLines(withOther);
    expect(lines.map(line => line.label)).toContain("مدفوعات أونلاين أخرى");
    expect(lines.at(-1)?.halala).toBe(750000);
    expect(sheetPaymentLines(withOther).at(-1)?.halala).toBe(750000);
  });

  it("shows a settled subscription refund as money that left", () => {
    const refunded = sheet({ subscriptionRefundHalala: 5000, grandTotalHalala: 736800 });
    const line = sheetSalesLines(refunded).find(row => row.label === "مرتجعات اشتراكات مسددة");
    expect(line?.halala).toBe(-5000);
  });

  it("counts cash, network and Moyasar as collected, but never app receivables", () => {
    // 176.50 + 2,874.00 + 3,224.00 — the 1,143.50 the apps owe is not money in hand.
    expect(collectedHalala(receipt())).toBe(627450);
  });

  it("formats halalas as two-decimal riyals", () => {
    expect(receiptSar(0)).toMatch(/٠/u);
    expect(receiptSar(100)).not.toEqual(receiptSar(10000));
  });

  it("prints a standalone document carrying every figure in order", () => {
    const html = buildReceiptHtml(receipt());
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("2026-12-28");
    for (const label of ["صافي المبيعات", "إجمالي الاشتراكات", "عدد فواتير المبيعات",
      "عدد الاشتراكات", "المدفوعات", "الكاش", "الشبكة", "كيتا", "ميسر"]) {
      expect(html).toContain(label);
    }
    expect(html.indexOf("صافي المبيعات")).toBeLessThan(html.indexOf("إجمالي الاشتراكات"));
    // `الكاش` is a substring of `الكاشير` in the meta line, so anchor the
    // ordering check on the payments heading itself.
    expect(html.indexOf("عدد الاشتراكات")).toBeLessThan(html.indexOf("<h2>المدفوعات</h2>"));
    expect(html).toContain(receiptSar(741800));
    expect(html).toContain("تقفيلة تلقائية");
    // No warning when nothing was recorded after the closing froze, and nothing
    // is unexplained between the two halves.
    expect(html).not.toContain("اتسجّل بعد التقفيلة");
    expect(html).not.toContain("مش مفسّر");
  });

  it("warns on the printed sheet about sales recorded after the closing froze", () => {
    const html = buildReceiptHtml(receipt({
      afterClosing: { invoiceCount: 41, refundCount: 0, netHalalas: 166600 },
    }));
    expect(html).toContain("اتسجّل بعد التقفيلة");
    expect(html).toContain("41");
  });

  it("says plainly when the two halves do not agree instead of hiding it", () => {
    const html = buildReceiptHtml(receipt({ sheet: sheet({ balanceHalala: 2500 }) }));
    expect(html).toContain("مش مفسّر");
  });

  it("escapes app names instead of letting them inject markup", () => {
    const html = buildReceiptHtml(receipt({
      sheet: sheet({ payments: { ...sheet().payments, apps: [
        { id: "x", label: "<script>alert(1)</script>", invoiceCount: 1, halala: 100 },
      ] } }),
    }));
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("says plainly when a closing was typed by a person", () => {
    const html = buildReceiptHtml(receipt({ automatic: false, generatedBy: "cashier" }));
    expect(html).toContain("تقفيلة بإدخال الموظف");
  });
});
