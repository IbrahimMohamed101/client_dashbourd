// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsQueueTable } from "../src/components/pages/operations-board/OperationsQueueTable";
import { getAllDeliveryOperationItems, getDeliveryCardAddress } from "../src/lib/deliveryOperations";
import { buildDeliverySlip } from "../src/lib/deliverySlip";
import { normalizeOperationsQueueItem } from "../src/lib/operationsBoard";

const chefCard = (id: string, grams = 150) => ({
  id,
  type: "chef_choice",
  title: { ar: "اختيار الشيف" },
  quantity: 1,
  lines: [`حصة البروتين المطلوبة: ${grams} جم`],
});

// Address arrives as separate fields; the backend sends no addressSummary.
const rawDelivery = (overrides: Record<string, unknown> = {}) => ({
  id: "day-1",
  entityId: "day-1",
  entityType: "subscription_day",
  source: "subscription",
  mode: "delivery",
  reference: "SUB-TEST01",
  status: "fulfilled",
  statusLabel: "مكتمل",
  customer: { id: "c1", name: "عميل تجريبي", phone: "+966500000000" },
  fulfillment: {
    type: "home_delivery",
    allergies: "مكسرات",
    delivery: {
      date: "2026-12-27",
      window: "10:00-12:00",
      address: {
        line1: "فيلا بجوار المسجد",
        line2: "الباب الخلفي",
        district: "الصفا",
        street: "شارع التحلية",
        building: "12",
        city: "جدة",
        lat: 21.5,
        lng: 39.2,
        notes: "اتصل قبل الوصول",
      },
    },
  },
  kitchen: {
    version: "v2",
    mealCount: 3,
    cards: [chefCard("a"), chefCard("b"), chefCard("c", 100)],
    addonGroups: [{ label: "اشتراك السناك", items: [{ name: "بروتين بار", quantity: 2 }] }],
    warnings: [],
  },
  allowedActions: [],
  ...overrides,
});

const deliveryItem = (overrides?: Record<string, unknown>) =>
  getAllDeliveryOperationItems([normalizeOperationsQueueItem(rawDelivery(overrides))])[0];

const table = (courier: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <OperationsQueueTable
      items={[deliveryItem()]}
      isPending={false}
      onAction={vi.fn()}
      showDeliveryPreparation={courier}
    />
  </QueryClientProvider>
);

beforeEach(() => vi.stubGlobal("print", vi.fn()));
afterEach(() => {
  window.dispatchEvent(new Event("afterprint"));
  cleanup();
  vi.unstubAllGlobals();
});

describe("courier delivery slip", () => {
  it("collects the customer, full address and counted items", () => {
    const slip = buildDeliverySlip(deliveryItem());
    expect(slip).toMatchObject({
      customerName: "عميل تجريبي",
      customerPhone: "+966500000000",
      date: "2026-12-27",
      window: "10:00-12:00",
      address: "فيلا بجوار المسجد",
      addressNotes: "اتصل قبل الوصول",
      allergies: "مكسرات",
      itemCount: 5,
    });
    expect(slip.addressDetails.map(({ value }) => value)).toEqual([
      "جدة", "الصفا", "شارع التحلية", "12", "الباب الخلفي",
    ]);
    expect(slip.locationUrl).toContain("21.5,39.2");
    expect(slip.meals.map(({ quantity }) => quantity)).toEqual([2, 1]);
    expect(slip.addons).toEqual([{ name: "بروتين بار", quantity: 2, details: ["اشتراك السناك"] }]);
  });

  it("says so when address or items are missing", () => {
    const slip = buildDeliverySlip(deliveryItem({ fulfillment: { type: "home_delivery" }, kitchen: null }));
    expect(slip.address).toBe("لا يوجد عنوان مسجل");
    expect(slip.locationUrl).toBeNull();
    expect(slip.itemsMessage).toBeTruthy();
  });

  it("prints from the courier card even when no actions remain, then cleans up", async () => {
    let printed = "";
    vi.mocked(window.print).mockImplementation(() => {
      printed = document.getElementById("delivery-slip-print-host")?.textContent ?? "";
    });
    render(table(true));
    await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    expect(window.print).toHaveBeenCalledTimes(1);
    for (const text of ["عميل تجريبي", "+966500000000", "عدد الأصناف: 5", "اختيار الشيف", "بروتين بار", "الصفا"]) {
      expect(printed).toContain(text);
    }
    window.dispatchEvent(new Event("afterprint"));
    expect(document.getElementById("delivery-slip-print-host")).toBeNull();
  });

  it("is not offered outside the courier board", () => {
    render(table(false));
    expect(screen.queryByRole("button", { name: "طباعة للمندوب" })).toBeNull();
  });

  it("shows the full address on the card instead of a dash", () => {
    render(table(true));
    expect(
      screen.getByText(
        "فيلا بجوار المسجد، الباب الخلفي، المدينة: جدة، الحي: الصفا، الشارع: شارع التحلية، رقم المبنى: 12"
      )
    ).toBeTruthy();
  });

  it("builds the card address without line1, and for one-time orders", () => {
    const raw = (address: unknown, extra = {}) =>
      normalizeOperationsQueueItem(
        rawDelivery({ fulfillment: { type: "home_delivery", delivery: { address } }, ...extra })
      );
    expect(getDeliveryCardAddress(raw({ district: "الصفا", building: "12" }))).toBe("الصفا، مبنى 12");
    expect(getDeliveryCardAddress(raw(null))).toBe("لا يوجد عنوان مسجل");

    const order = raw({ line1: "برج السلام" }, { entityType: "order", source: "one_time_order" });
    render(<OperationsQueueTable items={[order]} isPending={false} onAction={vi.fn()} />);
    expect(screen.getByText("برج السلام")).toBeTruthy();
    expect(screen.queryByText("الفرع غير محدد")).toBeNull();
  });
});
