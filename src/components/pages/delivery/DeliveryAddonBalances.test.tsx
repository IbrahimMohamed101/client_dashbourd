// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeliveryAddonBalances } from "./DeliveryAddonBalances";
import { normalizeDeliveryAddons } from "@/utils/fetchCourierDeliveries";
import type { DeliveryAddonBalance } from "@/types/dashboardOpsTypes";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/apis", () => ({ default: api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function snack(overrides: Partial<DeliveryAddonBalance> = {}): DeliveryAddonBalance {
  return {
    addonPlanId: "plan-1",
    balanceBucketId: "bucket-1",
    label: "اشتراك السناك",
    quantityPerDay: 1,
    totalQty: 7,
    remainingQty: 7,
    reservedQty: 0,
    consumedQty: 0,
    todayReservedQty: 0,
    todayConsumedQty: 0,
    canDeduct: true,
    blockReason: null,
    blockReasonAr: null,
    ...overrides,
  };
}

function renderBalances(addons: DeliveryAddonBalance[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DeliveryAddonBalances subscriptionDayId="day-1" customerName="عقيل" addons={addons} />
    </QueryClientProvider>
  );
}

describe("DeliveryAddonBalances", () => {
  beforeEach(() => {
    api.post.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
  });
  afterEach(() => cleanup());

  it("shows the snack subscription with its remaining balance", () => {
    renderBalances([snack({ remainingQty: 5, consumedQty: 2 })]);
    expect(screen.getByText("اشتراكات الإضافات")).toBeInTheDocument();
    expect(screen.getByText("اشتراك السناك")).toBeInTheDocument();
    expect(screen.getByText(/المتبقي/)).toHaveTextContent("المتبقي 5 من 7");
  });

  it("deducts today's portion after confirmation", async () => {
    api.post.mockResolvedValue({ data: { status: true, data: { deducted: true, deductedQty: 1 } } });
    renderBalances([snack()]);

    fireEvent.click(screen.getByRole("button", { name: /خصم حصة اليوم/ }));
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByText(/للعميل عقيل/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "تأكيد الخصم" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/api/courier/subscription-days/day-1/addons/deduct",
        { balanceBucketId: "bucket-1" }
      )
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("تم خصم حصة اليوم من رصيد الإضافة."));
  });

  it("shows the done state and no button once today's portion was deducted", () => {
    renderBalances([
      snack({ canDeduct: false, todayConsumedQty: 1, remainingQty: 6, consumedQty: 1, blockReason: "ALREADY_DEDUCTED_TODAY" }),
    ]);
    expect(screen.queryByRole("button", { name: /خصم حصة اليوم/ })).not.toBeInTheDocument();
    expect(screen.getByText("اتخصمت حصة اليوم")).toBeInTheDocument();
  });

  it("explains why deduction is blocked", () => {
    renderBalances([snack({ canDeduct: false, remainingQty: 0, consumedQty: 7, blockReason: "NO_ADDON_BALANCE", blockReasonAr: "رصيد الإضافة انتهى" })]);
    expect(screen.getByText("رصيد الإضافة انتهى")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /خصم حصة اليوم/ })).not.toBeInTheDocument();
  });

  it("shows a server error message", async () => {
    api.post.mockRejectedValue({ response: { data: { error: { code: "NO_ADDON_BALANCE", message: "x" } } } });
    renderBalances([snack()]);
    fireEvent.click(screen.getByRole("button", { name: /خصم حصة اليوم/ }));
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الخصم" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("رصيد الإضافة انتهى"));
  });
});

describe("normalizeDeliveryAddons", () => {
  it("keeps valid rows and drops rows without a bucket", () => {
    const rows = normalizeDeliveryAddons([
      { balanceBucketId: "b1", labelI18n: { ar: "سناك", en: "Snack" }, quantityPerDay: 1, totalQty: 7, remainingQty: 6, canDeduct: true },
      { label: "بدون رصيد" },
      "junk",
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ balanceBucketId: "b1", label: "سناك", remainingQty: 6, canDeduct: true });
    expect(normalizeDeliveryAddons(undefined)).toEqual([]);
  });
});
