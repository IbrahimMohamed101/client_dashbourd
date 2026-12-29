// The day sheet printed at the end of the business day. It reads top to bottom
// the way Hema asked for it: what was sold (sales, then subscriptions, each as
// net + VAT + total), the two counts, and then how the money actually arrived —
// cash, network, each delivery app, Moyasar. The two halves are the same money
// seen twice, so the server proves they come to the same riyal before printing.
export type ClosingReceiptMoney = {
  cashHalala: number;
  networkHalala: number;
  moyasarHalala: number;
  appReceivableHalala: number;
  counterTotalHalala: number;
  grandTotalHalala: number;
};

export type ClosingReceiptApp = {
  id: string;
  label: string;
  invoiceCount: number;
  halala: number;
};

// Computed once on the server so a reprint of a frozen closing never drifts.
export type ClosingReceiptSheet = {
  sales: {
    exVatHalala: number; vatHalala: number; totalHalala: number;
    invoiceCount: number; refundCount: number;
  };
  subscriptions: {
    exVatHalala: number; vatHalala: number; totalHalala: number; count: number;
  };
  combinedTotalHalala: number;
  otherOnlineHalala: number;
  subscriptionRefundHalala: number;
  grandTotalHalala: number;
  balanceHalala: number;
  payments: {
    cashHalala: number; networkHalala: number; moyasarHalala: number;
    apps: ClosingReceiptApp[]; appsTotalHalala: number;
  };
};

export type ClosingReceiptChannel = {
  id: string;
  label?: string | null;
  invoiceCount: number;
  grossHalalas: number;
  refundsHalalas: number;
  netHalalas: number;
};

export type ClosingReceipt = {
  businessDate: string;
  currency: string;
  status: "new" | "draft" | "submitted" | "approved";
  closingVersion: "LEGACY_V1" | "POS_V2";
  generatedBy: "cashier" | "system";
  automatic: boolean;
  frozen: boolean;
  period?: { start: string; end: string; timezone: string; cutoff: string };
  money: ClosingReceiptMoney;
  sheet: ClosingReceiptSheet;
  pos: {
    invoiceCount: number; refundCount: number; grossHalalas: number;
    refundsHalalas: number; netHalalas: number; vatHalalas: number;
    channels: ClosingReceiptChannel[];
  };
  subscriptions: {
    paymentCount: number; cashHalalas: number; visaHalalas: number; refundsHalala: number;
  };
  online: { provider: string; paymentCount: number; moyasarHalalas: number;
    byTypeHalalas: Record<string, number> };
  afterClosing?: {
    invoiceCount: number; refundCount: number; netHalalas: number;
    subscriptionPaymentCount?: number; subscriptionHalalas?: number;
  } | null;
  reasonCodes: string[];
  submittedAt: string | null;
  approvedAt: string | null;
  printedAt: string;
};

export type ReceiptLine = {
  label: string;
  halala?: number;
  count?: number;
  emphasis?: boolean;
};

const statusLabels: Record<string, string> = {
  new: "لم تُحفظ",
  draft: "مسودة",
  submitted: "بانتظار اعتماد المدير",
  approved: "معتمدة",
};

export const receiptStatusLabel = (status: string) => statusLabels[status] ?? status;

export const receiptSar = (halala: number) =>
  new Intl.NumberFormat("ar-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(halala / 100);

export const receiptClock = (iso?: string | null) => {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime())
    ? new Intl.DateTimeFormat("ar-EG", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" })
      .format(at)
    : "—";
};

// The sold half of the sheet. The two adjustment lines only appear when they
// carry money, so a normal day reads as the six lines that were asked for and
// still adds up to the total underneath them.
export function sheetSalesLines(sheet: ClosingReceiptSheet): ReceiptLine[] {
  const lines: ReceiptLine[] = [
    { label: "صافي المبيعات", halala: sheet.sales.exVatHalala },
    { label: "القيمة المضافة", halala: sheet.sales.vatHalala },
    { label: "إجمالي المبيعات", halala: sheet.sales.totalHalala },
    { label: "صافي الاشتراكات", halala: sheet.subscriptions.exVatHalala },
    { label: "القيمة المضافة", halala: sheet.subscriptions.vatHalala },
    { label: "إجمالي الاشتراكات", halala: sheet.subscriptions.totalHalala },
  ];
  if (sheet.otherOnlineHalala) {
    lines.push({ label: "مدفوعات أونلاين أخرى", halala: sheet.otherOnlineHalala });
  }
  if (sheet.subscriptionRefundHalala) {
    lines.push({ label: "مرتجعات اشتراكات مسددة", halala: -sheet.subscriptionRefundHalala });
  }
  lines.push({ label: "الإجمالي للمبيعات والاشتراكات شامل القيمة المضافة",
    halala: sheet.grandTotalHalala, emphasis: true });
  return lines;
}

export function sheetCountLines(sheet: ClosingReceiptSheet): ReceiptLine[] {
  return [
    { label: "عدد فواتير المبيعات", count: sheet.sales.invoiceCount },
    { label: "عدد الاشتراكات", count: sheet.subscriptions.count },
  ];
}

// How the money arrived. Every delivery app that sold today gets its own line,
// by its Arabic name, so a new app shows up the day it makes its first sale.
export function sheetPaymentLines(sheet: ClosingReceiptSheet): ReceiptLine[] {
  const { payments } = sheet;
  return [
    { label: "الكاش", halala: payments.cashHalala },
    { label: "الشبكة", halala: payments.networkHalala },
    ...payments.apps.map((app) => ({ label: app.label, halala: app.halala })),
    { label: "ميسر", halala: payments.moyasarHalala },
    { label: "إجمالي المدفوعات", halala: payments.cashHalala + payments.networkHalala
      + payments.appsTotalHalala + payments.moyasarHalala, emphasis: true },
  ];
}

// Money the cashier is answerable for right now: the drawer, the terminal and
// the gateway. App receivables are excluded — they have not been collected.
export function collectedHalala(receipt: ClosingReceipt) {
  return receipt.money.cashHalala + receipt.money.networkHalala + receipt.money.moyasarHalala;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/gu, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] as string);

const row = (label: string, value: string, emphasis = false) =>
  `<tr class="${emphasis ? "total" : ""}"><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;

const moneyRows = (lines: ReceiptLine[]) => lines
  .map((line) => row(line.label, receiptSar(line.halala ?? 0), line.emphasis))
  .join("\n");

const countRows = (lines: ReceiptLine[]) => lines
  .map((line) => row(line.label, String(line.count ?? 0)))
  .join("\n");

// A plain self-contained document, so the printed sheet never depends on the
// dashboard's stylesheet being loaded in the print frame.
export function buildReceiptHtml(receipt: ClosingReceipt): string {
  const { sheet } = receipt;
  const after = receipt.afterClosing
    ? `<p class="warn">اتسجّل بعد التقفيلة ${receipt.afterClosing.invoiceCount} فاتورة بصافي ${
      receiptSar(receipt.afterClosing.netHalalas)} ر.س ومش داخلين في الأرقام دي.</p>`
    : "";
  // Never print a sheet whose two halves disagree without saying so.
  const unbalanced = sheet.balanceHalala
    ? `<p class="warn">فيه فرق ${receiptSar(sheet.balanceHalala)} ر.س مش مفسّر بين إجمالي المبيعات والاشتراكات وبين المدفوعات. راجع التقفيلة قبل ما تعتمدها.</p>`
    : "";
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>تقفيلة ${escapeHtml(receipt.businessDate)} - بيسك دايت</title>
  <style>
    body { font-family: Arial, sans-serif; padding: 24px; color: #111827; max-width: 480px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { font-size: 12px; color: #4b5563; margin: 0 0 16px; line-height: 1.8; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 16px; }
    th { text-align: right; font-weight: 500; padding: 6px 0; }
    td { text-align: left; font-variant-numeric: tabular-nums; padding: 6px 0; }
    tr.total th, tr.total td { border-top: 2px solid #111827; font-weight: 700; font-size: 16px; padding-top: 10px; }
    h2 { font-size: 13px; margin: 16px 0 4px; color: #4b5563; }
    .warn { font-size: 12px; color: #92400e; border: 1px solid #fcd34d; padding: 8px; border-radius: 6px; }
    .foot { font-size: 11px; color: #6b7280; margin-top: 20px; line-height: 1.8; }
  </style>
</head>
<body>
  <h1>تقفيلة يوم ${escapeHtml(receipt.businessDate)}</h1>
  <p class="meta">
    بيسك دايت — حسابات المطعم<br />
    الحالة: ${escapeHtml(receiptStatusLabel(receipt.status))}<br />
    ${receipt.automatic ? "تقفيلة تلقائية من فواتير الكاشير والمدفوعات المسجلة" : "تقفيلة بإدخال الموظف"}<br />
    ${receipt.period ? `يوم العمل: ${escapeHtml(receiptClock(receipt.period.start))} — ${escapeHtml(receiptClock(receipt.period.end))}<br />` : ""}
    طُبعت: ${escapeHtml(receiptClock(receipt.printedAt))}
  </p>
  <table><tbody>
${moneyRows(sheetSalesLines(sheet))}
  </tbody></table>
  <table><tbody>
${countRows(sheetCountLines(sheet))}
  </tbody></table>
  <h2>المدفوعات</h2>
  <table><tbody>
${moneyRows(sheetPaymentLines(sheet))}
  </tbody></table>
  ${unbalanced}
  ${after}
  <p class="foot">
    القيمة المضافة 15% محسوبة داخل السعر، مش مضافة عليه.
    الكاش والشبكة اتحصّلوا على الكاشير. ميسر بيوصل حساب البنك من البوابة.
    مستحقات التطبيقات لسه متحصّلتش، فهي مش فلوس في إيدك.
    المبيعات مش معناها صافي الربح.
  </p>
</body>
</html>`;
}
