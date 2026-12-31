import api from "@/lib/apis";
import type { Channel } from "./previewCatalog";

export type PosDiscount = { type: "percent" | "fixed"; value: number } | null;
export type PosFinanceLineInput = {
  productId: string;
  variantId: string;
  quantity: number;
  discount?: PosDiscount;
  addons: { productId: string; quantity: number; discount?: PosDiscount }[];
};
/** The server applies the benefit; the client only names the member and what it showed. */
export type PosStaffRequest = { memberId: string; discountPercent: number; freeMealItemIndex: number | null };
export type PosStaffRecord = {
  memberId: string; code: string; name: string; discountPercent: number;
  freeMeal: { lineId: string; name: string; variantLabel: string; valueHalalas: number } | null;
};
export type PosFinanceQuoteRequest = {
  revision: number;
  channel: Channel;
  items: PosFinanceLineInput[];
  invoiceDiscount?: PosDiscount;
  staff?: PosStaffRequest;
};
export type PosFinanceLine = {
  id: string;
  parentLineId: string | null;
  kind: "product" | "addon";
  productId: string;
  variantId: string;
  name: string;
  variantLabel: string;
  quantity: number;
  perMealAddonQuantity?: number;
  unitPriceHalalas: number;
  beforeDiscountHalalas: number;
  lineDiscountHalalas: number;
  invoiceDiscountPartHalalas: number;
  grossHalalas: number;
  vatHalalas: number;
  netHalalas: number;
  discount: PosDiscount;
};
export type PosFinanceTotals = {
  beforeDiscountHalalas: number;
  lineDiscountHalalas: number;
  invoiceDiscountHalalas: number;
  totalDiscountHalalas: number;
  grossHalalas: number;
  vatHalalas: number;
  netHalalas: number;
};
export type PosFinanceQuote = {
  revision: number;
  channel: Channel;
  currency: "SAR";
  lines: PosFinanceLine[];
  totals: PosFinanceTotals;
  rounding: "HALF_UP_PER_LINE";
  vatRate: "15%";
  invoiceDiscount: PosDiscount;
  kind: "STAGING_TEST_NON_TAX";
  note: string;
  staff?: PosStaffRecord;
};
export type PosSaleIntent = PosFinanceQuoteRequest & {
  serviceMode?: "restaurant" | "dine-in" | "takeaway" | "delivery";
  externalOrderNumber?: string;
  appPaymentStatus?: "paid" | "cash";
  tender?: { method: "cash"; receivedHalalas: number } | { method: "network" }
    /** Part network, the rest cash. The server derives the cash part. */
    | { method: "split"; networkHalalas: number; receivedHalalas: number };
};
export type PosActor = { id: string; name: string | null; email: string; role: string };
export type PosSeller = {
  legalNameAr: string; legalNameEn: string; vatRegistrationNumber: string;
  crNumber: string; addressAr: string; addressEn: string;
};
export type PosInvoice = {
  _id: string;
  number: string;
  sequence: number;
  documentKind?: "SIMPLIFIED_TAX_INVOICE" | "STAGING_TEST_NON_TAX";
  documentType?: "SIMPLIFIED_TAX_INVOICE" | "STAGING_TEST_NON_TAX";
  seller?: PosSeller;
  qrPayloadBase64?: string | null;
  publishedRevision: number;
  channel: Channel;
  serviceMode: string;
  actor: PosActor;
  issuedAt: string;
  note: string;
  lines: PosFinanceLine[];
  totals: PosFinanceTotals;
  tender: {
    method: "cash" | "network" | "split" | "app_receivable";
    /** Split payments only: the two parts add up to the invoice total. */
    cashHalalas?: number;
    networkHalalas?: number;
    receivedHalalas?: number | null;
    changeHalalas?: number | null;
    reportedStatus?: "paid" | "cash";
  };
  externalOrderNumber: string | null;
  appPaymentStatus: "paid" | "cash" | null;
  /** Staff sales only; frozen at the time of sale. */
  staff?: PosStaffRecord;
};
export type PosRefund = {
  _id: string;
  documentKind?: "CREDIT_NOTE" | "STAGING_TEST_NON_TAX";
  documentType?: "CREDIT_NOTE" | "STAGING_TEST_NON_TAX";
  seller?: PosSeller;
  qrPayloadBase64?: string | null;
  number: string;
  invoiceId: string;
  invoiceNumber: string;
  reason: string;
  method: "cash" | "network" | "external";
  lines: { lineId: string; name: string; variantLabel: string; quantity: number;
    grossHalalas: number; vatHalalas: number; netHalalas: number }[];
  totals: { grossHalalas: number; vatHalalas: number; netHalalas: number };
  actor: PosActor;
  recordedAt: string;
  note: string;
};
export type PosRefundRequest = {
  invoiceId: string;
  reason: string;
  method: "cash" | "network" | "external";
  lines: { lineId: string; quantity: number }[];
};
const base = "/api/dashboard/pos";

export async function fetchFinancialQuote(body: PosFinanceQuoteRequest): Promise<PosFinanceQuote> {
  const res = await api.post<{ data: PosFinanceQuote }>(base + "/checkout/quote", body);
  return res.data.data;
}
export async function issuePosSale(body: PosSaleIntent, key: string): Promise<PosInvoice> {
  const res = await api.post<{ data: PosInvoice }>(base + "/sales", body, {
    headers: { "Idempotency-Key": key },
  });
  return res.data.data;
}
export async function listPosSales(): Promise<PosInvoice[]> {
  const res = await api.get<{ data: PosInvoice[] }>(base + "/sales");
  return res.data.data;
}
/** A sales-log row: the frozen invoice plus what came back from it so far. */
export type PosRefundStatus = "none" | "partial" | "full";
export type PosSaleRow = PosInvoice & {
  businessDate: string;
  refundStatus: PosRefundStatus;
  refundedHalalas: number;
  refundCount: number;
};
export type PosPagination = { page: number; limit: number; total: number; pages: number };
export type PosSalesQuery = {
  from?: string; to?: string; q?: string; channel?: string;
  payment?: string; refund?: string; page?: number;
};
export type PosSalesHistory = {
  items: PosSaleRow[];
  summary: { invoiceCount: number; grossHalalas: number; refundedHalalas: number; netHalalas: number;
    cashHalalas: number; networkHalalas: number; appHalalas: number };
  pagination: PosPagination;
  /** allDates: the search named a document, so the chosen days were ignored. */
  range: { from: string; to: string; allDates: boolean };
  currentBusinessDate: string;
  /** What this login may return; the server enforces it again on every refund. */
  refundScope: "none" | "same_day" | "any_day";
};
export type PosRefundHistory = {
  items: PosRefund[];
  summary: { refundCount: number; grossHalalas: number };
  pagination: PosPagination;
  range: { from: string; to: string };
  currentBusinessDate: string;
};
export type PosAuditEvent = {
  _id: string; event: string; at: string; refundId: string | null;
  actor: Partial<PosActor>; details: Record<string, unknown>;
};
const withoutBlanks = (query: PosSalesQuery) =>
  Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== ""));
export async function searchPosSales(query: PosSalesQuery): Promise<PosSalesHistory> {
  const res = await api.get<{ data: PosSalesHistory }>(base + "/sales-history", { params: withoutBlanks(query) });
  return res.data.data;
}
export async function searchPosRefunds(query: Pick<PosSalesQuery, "from" | "to" | "page">): Promise<PosRefundHistory> {
  const res = await api.get<{ data: PosRefundHistory }>(base + "/refunds", { params: withoutBlanks(query) });
  return res.data.data;
}
export async function getPosSaleTimeline(id: string): Promise<{ events: PosAuditEvent[]; refunds: PosRefund[] }> {
  const res = await api.get<{ data: { events: PosAuditEvent[]; refunds: PosRefund[] } }>(
    base + "/sales/" + encodeURIComponent(id) + "/timeline"
  );
  return res.data.data;
}
export async function recordPosReprint(kind: "sale" | "refund", id: string): Promise<void> {
  await api.post(base + (kind === "sale" ? "/sales/" : "/refunds/") + encodeURIComponent(id) + "/reprints");
}
export async function getPosSale(id: string): Promise<PosInvoice> {
  const res = await api.get<{ data: PosInvoice }>(base + "/sales/" + encodeURIComponent(id));
  return res.data.data;
}
export async function listPosRefunds(invoiceId: string): Promise<PosRefund[]> {
  const res = await api.get<{ data: PosRefund[] }>(
    base + "/sales/" + encodeURIComponent(invoiceId) + "/refunds"
  );
  return res.data.data;
}
export async function getPosRefund(id: string): Promise<PosRefund> {
  const res = await api.get<{ data: PosRefund }>(base + "/refunds/" + encodeURIComponent(id));
  return res.data.data;
}
export async function recordPosRefund(body: PosRefundRequest, key: string): Promise<PosRefund> {
  const res = await api.post<{ data: PosRefund }>(base + "/refunds", body, {
    headers: { "Idempotency-Key": key },
  });
  return res.data.data;
}

export type PosOperationState = {
  status: "pending" | "committed" | "rejected" | "abandoned";
  kind: "sale" | "refund";
  resultId: string | null;
  resultNumber: string | null;
  errorCode: string | null;
};
export async function getPosOperation(key: string): Promise<PosOperationState | null> {
  try {
    const res = await api.get<{ data: PosOperationState }>(
      base + "/operations/" + encodeURIComponent(key)
    );
    return res.data.data;
  } catch (cause) {
    // 404 is only a display state, NEVER permission to create another key.
    const { parseApiError } = await import("@/lib/apiErrors");
    if (parseApiError(cause).status === 404) return null;
    throw cause;
  }
}
export async function getActivePosOperation(kind: "sale" | "refund"): Promise<{
  key: string; status: string; kind: string;
} | null> {
  const res = await api.get<{ data: { key: string; status: string; kind: string } | null }>(
    base + "/operations/active/" + kind
  );
  return res.data.data;
}
export async function abandonPosOperation(
  key: string, kind: "sale" | "refund"
): Promise<PosOperationState> {
  const res = await api.post<{ data: PosOperationState }>(
    base + "/operations/" + encodeURIComponent(key) + "/abandon", { kind }
  );
  return res.data.data;
}
