// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddonPurchaseSection } from "./AddonPurchaseSection";
import type { AddonPurchaseOptions, AddonPurchasePlanOption } from "@/types/subscriptionAddonPurchaseTypes";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/apis", () => ({ default: api }));
vi.mock("@/components/global/ToastMessage", () => ({ ToastMessage: vi.fn() }));

function quote(days: number, quantityPerDay: number, unitPriceHalala: number, remaining: number, daysLeft: number) {
  const units = days * quantityPerDay;
  const balanceAfter = remaining + units;
  const allowed = balanceAfter <= daysLeft * quantityPerDay;
  return {
    days, quantityPerDay, unitPriceHalala, totalHalala: unitPriceHalala * quantityPerDay,
    totalSar: (unitPriceHalala * quantityPerDay) / 100, units, balanceAfter,
    capacity: daysLeft * quantityPerDay, allowed,
    reason: allowed ? null : "EXCEEDS_REMAINING_DAYS",
    reasonAr: allowed ? null : "الرصيد بعد الإضافة أكبر مما يمكن استهلاكه قبل نهاية الاشتراك.",
  };
}

function plan(overrides: Partial<AddonPurchasePlanOption> & { prices: Record<number, number> }): AddonPurchasePlanOption {
  const { prices, ...rest } = overrides;
  const base: AddonPurchasePlanOption = {
    addonPlanId: "salad", name: { ar: "اشتراك السلطة الصغيرة", en: "Small salad" },
    description: { ar: "", en: "" }, imageUrl: "", category: "small_salad", allowanceCategory: "small_salad",
    maxPerDay: 2, owned: false, quantityPerDayLocked: false, quantityPerDay: 1, quantityChoices: [1, 2],
    balance: null, blockedReason: null, blockedReasonAr: null, durations: [],
    ...rest,
  };
  const remaining = base.balance?.remainingQty ?? 0;
  base.durations = Object.entries(prices).map(([days, price]) => ({
    days: Number(days),
    unitPriceHalala: price,
    quotes: base.quantityChoices.map((qty) => quote(Number(days), qty, price, remaining, 21)),
  }));
  return base;
}

const options: AddonPurchaseOptions = {
  subscriptionId: "sub-1", status: "active", businessDate: "2026-12-10", validityEndDate: "2026-12-30",
  daysLeft: 21, canPurchase: true, blockedReason: null, blockedReasonAr: null, currency: "SAR",
  addonPlans: [
    plan({ prices: { 7: 9000, 26: 16000, 30: 27000 } }),
    plan({
      addonPlanId: "juice", name: { ar: "عصير", en: "Juice" }, category: "juice", maxPerDay: 1,
      owned: true, quantityPerDayLocked: true, quantityChoices: [1],
      balance: { bucketId: "b1", purchasedQty: 30, remainingQty: 5, reservedQty: 1, consumedQty: 24 },
      prices: { 7: 10000, 30: 30000 },
    }),
  ],
  paymentMethodOptions: [
    { method: "cash", key: "cash", label: "Cash", labelAr: "كاش" },
    { method: "visa", key: "visa", label: "Visa / Card", labelAr: "فيزا" },
  ],
  purchases: [],
};

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AddonPurchaseSection subscriptionId="sub-1" />
    </QueryClientProvider>
  );
}

async function openDialog() {
  const button = screen.getByRole("button", { name: /إضافة اشتراك إضافة/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

afterEach(cleanup);
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockResolvedValue({ data: { status: true, data: options } });
});

describe("AddonPurchaseSection", () => {
  it("shows the remaining balance of owned add-on subscriptions", async () => {
    mount();
    const juice = await screen.findByRole("progressbar", { name: /عصير/ });
    expect(juice).toHaveAttribute("aria-valuenow", "5");
    expect(screen.getByText("متبقي من 30")).toBeInTheDocument();
  });

  it("disables durations that cannot be consumed before the subscription ends", async () => {
    mount();
    await openDialog();
    const dialog = await screen.findByRole("dialog");
    const durations = within(dialog).getAllByRole("radio").filter((el) => /يوم|أيام/.test(el.textContent ?? ""));
    const sevenDays = durations.find((el) => el.textContent?.includes("7 أيام"));
    const twentySix = durations.find((el) => el.textContent?.includes("26 يوم"));
    expect(sevenDays).toBeEnabled();
    expect(twentySix).toBeDisabled();
  });

  it("sends the server quote with one idempotency key and reuses it on retry", async () => {
    api.post
      .mockRejectedValueOnce(Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" }))
      .mockResolvedValueOnce({ data: { status: true, data: { balance: { remainingQty: 7 } } } });
    mount();
    await openDialog();
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: /فيزا/ }));
    const confirm = within(dialog).getByRole("button", { name: /تأكيد تحصيل/ });
    expect(confirm).toHaveTextContent("فيزا");

    fireEvent.click(confirm);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/تعذر الاتصال/);
    fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد تحصيل/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));

    const [url, payload, config] = api.post.mock.calls[0];
    expect(url).toBe("/api/dashboard/subscriptions/sub-1/addon-purchases");
    expect(payload).toEqual({
      addonPlanId: "salad", days: 7, quantityPerDay: 1,
      payment: { method: "visa", collectedAmountHalala: 9000 },
    });
    const firstKey = config.headers["Idempotency-Key"];
    expect(firstKey).toMatch(/^addon-purchase:/);
    expect(api.post.mock.calls[1][2].headers["Idempotency-Key"]).toBe(firstKey);
  });

  it("uses a new key when the request changes and locks the daily quantity of owned add-ons", async () => {
    api.post.mockRejectedValue({ response: { status: 422, data: { ok: false, error: { code: "PAYMENT_AMOUNT_MISMATCH", message: "x" } } } });
    mount();
    await openDialog();
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد تحصيل/ }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/المبلغ تغيّر/);

    fireEvent.click(within(dialog).getByRole("button", { name: "زيادة الكمية" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد تحصيل/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[1][1].quantityPerDay).toBe(2);
    expect(api.post.mock.calls[1][1].payment.collectedAmountHalala).toBe(18000);
    expect(api.post.mock.calls[1][2].headers["Idempotency-Key"]).not.toBe(api.post.mock.calls[0][2].headers["Idempotency-Key"]);

    fireEvent.click(within(dialog).getByRole("radio", { name: /عصير/ }));
    expect(within(dialog).queryByRole("button", { name: "زيادة الكمية" })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/نفس كمية اشتراك العميل الحالي/)).toBeInTheDocument();
  });

  it("explains why purchasing is blocked", async () => {
    api.get.mockResolvedValue({ data: { status: true, data: {
      ...options, canPurchase: false, blockedReason: "SUBSCRIPTION_NOT_ACTIVE",
      blockedReasonAr: "يجب أن يكون الاشتراك نشطًا لإضافة اشتراك إضافة.",
    } } });
    mount();
    expect(await screen.findByText(/يجب أن يكون الاشتراك نشطًا/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /إضافة اشتراك إضافة/ })).toBeDisabled();
  });
});
