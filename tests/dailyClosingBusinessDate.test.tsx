// @vitest-environment jsdom
import { Suspense } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Route } from "../src/routes/_protected/daily-closing/index";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
const auth = vi.hoisted(() => ({ role: "restaurant" }));
vi.mock("@/lib/apis", () => ({ default: api }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { role: auth.role } }) }));
// The browser clock is a day ahead of the business day: this is the 00:16 Riyadh
// situation that let a whole night of sales fall outside the closing.
vi.mock("@/utils/ksaDate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/ksaDate")>()),
  getTodayKSADate: () => "2026-12-29",
}));

afterEach(cleanup);
beforeEach(() => {
  vi.resetAllMocks();
  auth.role = "restaurant";
});

const bounds = {
  businessDate: "2026-12-28",
  start: "2026-12-28T03:00:00.000Z",
  end: "2026-12-29T03:00:00.000Z",
  timezone: "Asia/Riyadh",
  cutoff: "06:00",
};

const closingView = (overrides: Record<string, unknown> = {}) => ({
  businessDate: "2026-12-28",
  status: "new",
  closingVersion: "LEGACY_V1",
  calculationMode: "legacy_calculate_closing",
  requiresReason: false,
  reasonCodes: [],
  channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0, other: [] },
  collections: { cashHalala: 0, cardHalala: 0 },
  confirmedSubscriptionCount: null,
  discrepancyReason: "",
  notes: "",
  history: [],
  automatic: { count: 0, amountHalala: 0, cashHalala: 0, cardHalala: 0, moyasarHalala: 0,
    unknownHalala: 0, inferredPaymentDatesCount: 0, rows: [] },
  summary: { totalSalesHalala: 0, appReceivablesHalala: 0, localExpectedHalala: 0,
    localRecordedHalala: 0, localDifferenceHalala: 0, overallDifferenceHalala: 0,
    recordedPlusReceivablesHalala: 0, subscriptionCountDifference: 0 },
  businessDayBounds: bounds,
  businessDayEnded: false,
  currentBusinessDate: "2026-12-28",
  manualChannelConflicts: [],
  submittedAt: null,
  approvedAt: null,
  ...overrides,
});

function routeApi(view: Record<string, unknown>) {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith("/current-business-date")
      ? { data: { data: bounds } }
      : { data: { data: view } });
}

async function mountPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await Route.options.component?.preload?.();
  const Page = Route.options.component! as React.ComponentType;
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <Suspense fallback={<div>Loading closing</div>}><Page /></Suspense>
      </QueryClientProvider>
    );
  });
}

it("opens on the server business date, not on the browser calendar date", async () => {
  routeApi(closingView());
  await mountPage();
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith("/api/dashboard/daily-closings/current-business-date"));
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith("/api/dashboard/daily-closings/2026-12-28"));
  // The browser's own date must never be fetched, not even first.
  expect(api.get).not.toHaveBeenCalledWith("/api/dashboard/daily-closings/2026-12-29");
  expect(screen.getByLabelText("تاريخ يوم العمل — السعودية")).toHaveValue("2026-12-28");
});

it("shows the business-day window and warns that the day has not ended", async () => {
  routeApi(closingView());
  await mountPage();
  await screen.findByText(/يوم العمل ده بيبدأ/);
  await screen.findByText(/يوم العمل ده لسه مخلصش/);
});

it("tells a non-admin that the cashier money is not counted and who can fix it", async () => {
  routeApi(closingView({
    posActivation: { available: false, canActivate: false,
      code: "POS_CLOSING_SAVED_CLOSING_EXISTS",
      message: "فيه تقفيلة محفوظة في اليوم ده أو بعده؛ اختار يوم بعدها." },
  }));
  await mountPage();
  await screen.findByText(/التقفيل التلقائي مش متفعّل/);
  await screen.findByText(/المدير لازم يفعّله/);
  expect(screen.queryByRole("button", { name: /تفعيل التقفيل التلقائي/ })).not.toBeInTheDocument();
});

it("offers the activation button to an admin on a day that still allows it", async () => {
  auth.role = "admin";
  routeApi(closingView({
    posActivation: { available: true, canActivate: true, code: null, message: null },
  }));
  await mountPage();
  await screen.findByRole("button", { name: /تفعيل التقفيل التلقائي/ });
  expect(screen.queryByText(/التقفيل التلقائي مش متفعّل/)).not.toBeInTheDocument();
});

it("blocks sending while a manual channel duplicates a cashier channel", async () => {
  routeApi(closingView({
    status: "draft",
    businessDayEnded: true,
    manualChannelConflicts: ["جاهز"],
    channels: { restaurantHalala: 0, hungerstationHalala: 0, keetaHalala: 0,
      other: [{ name: "جاهز", amountHalala: 5000 }] },
  }));
  await mountPage();
  await screen.findByText(/متسجلة أصلاً على الكاشير/);
  expect(screen.getByRole("button", { name: /حفظ وإرسال/ })).toBeDisabled();
});

it("reports the sales recorded after a legacy closing was submitted", async () => {
  routeApi(closingView({
    status: "submitted",
    businessDayEnded: true,
    submittedAt: "2026-12-27T21:16:22.790Z",
    posAfterClosing: { invoiceCount: 34, refundCount: 0, netHalalas: 130006,
      subscriptionPaymentCount: 0, subscriptionHalalas: 0, closingVersion: "LEGACY_V1" },
  }));
  await mountPage();
  await screen.findByText(/34 فاتورة/);
});
