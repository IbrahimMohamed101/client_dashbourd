// The day sheet the cashier prints at the end of the shift: what the day took
// and how it arrived. Cash and network passed the counter, Moyasar came
// through the gateway, and app receivables are still owed by the apps.
export type ClosingReceiptMoney = {
  cashHalala: number;
  networkHalala: number;
  moyasarHalala: number;
  appReceivableHalala: number;
  counterTotalHalala: number;
  grandTotalHalala: number;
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

export type ReceiptLine = { label: string; halala: number; emphasis?: boolean };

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

// Money in, grouped the way it actually arrived. App receivables sit apart from
// the three collection channels because nobody has been paid them yet.
export function receiptLines(receipt: ClosingReceipt): ReceiptLine[] {
  const { money } = receipt;
  return [
    { label: "كاش في الدرج", halala: money.cashHalala },
    { label: "شبكة (جهاز نقاط البيع)", halala: money.networkHalala },
    { label: "ميسر (دفع أونلاين)", halala: money.moyasarHalala },
    { label: "مستحق على التطبيقات", halala: money.appReceivableHalala },
    { label: "إجمالي اللي دخل النهارده", halala: money.grandTotalHalala, emphasis: true },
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

// A plain self-contained document, so the printed sheet never depends on the
// dashboard's stylesheet being loaded in the print frame.
export function buildReceiptHtml(receipt: ClosingReceipt): string {
  const lines = receiptLines(receipt)
    .map((line) => row(line.label, receiptSar(line.halala), line.emphasis))
    .join("\n");
  const channels = receipt.pos.channels
    .map((channel) => row(
      `${channel.label || channel.id} (${channel.invoiceCount})`,
      receiptSar(channel.netHalalas)))
    .join("\n");
  const after = receipt.afterClosing
    ? `<p class="warn">اتسجّل بعد التقفيلة ${receipt.afterClosing.invoiceCount} فاتورة بصافي ${
      receiptSar(receipt.afterClosing.netHalalas)} ر.س ومش داخلين في الأرقام دي.</p>`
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
${lines}
  </tbody></table>
  <h2>فواتير الكاشير</h2>
  <table><tbody>
${row("عدد الفواتير", String(receipt.pos.invoiceCount))}
${row("إجمالي المبيعات", receiptSar(receipt.pos.grossHalalas))}
${row("المرتجعات", receiptSar(receipt.pos.refundsHalalas))}
${row("صافي المبيعات", receiptSar(receipt.pos.netHalalas))}
${row("ضريبة القيمة المضافة", receiptSar(receipt.pos.vatHalalas))}
  </tbody></table>
  ${channels ? `<h2>حسب القناة (صافي)</h2>\n  <table><tbody>\n${channels}\n  </tbody></table>` : ""}
  <h2>الاشتراكات</h2>
  <table><tbody>
${row("عدد الدفعات", String(receipt.subscriptions.paymentCount))}
${row("كاش", receiptSar(receipt.subscriptions.cashHalalas))}
${row("شبكة", receiptSar(receipt.subscriptions.visaHalalas))}
${row("ميسر", receiptSar(receipt.online.moyasarHalalas))}
  </tbody></table>
  ${after}
  <p class="foot">
    الكاش والشبكة اتحصّلوا على الكاشير. ميسر بيوصل حساب البنك من البوابة.
    مستحقات التطبيقات لسه متحصّلتش، فهي مش فلوس في إيدك.
    المبيعات مش معناها صافي الربح.
  </p>
</body>
</html>`;
}
