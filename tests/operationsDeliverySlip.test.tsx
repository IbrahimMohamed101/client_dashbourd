// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsQueueTable } from "../src/components/pages/operations-board/OperationsQueueTable";
import { getAllDeliveryOperationItems, getDeliveryCardAddress } from "../src/lib/deliveryOperations";
import { buildDeliverySlip } from "../src/lib/deliverySlip";
import { getPendingSlipAddons } from "../src/lib/deliverySlipAddons";
import { readDeliverySlipMealMenu } from "../src/lib/deliverySlipMealChoices";
import api from "../src/lib/apis";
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

const option = (ar: string) => ({ name: ar, nameI18n: { ar, en: "" } });
const menuResponse = {
  status: true,
  data: {
    builderCatalog: {
      sections: [
        { key: "beef", products: [{ optionGroups: [{ key: "beef", sourceKey: "proteins", options: [option("كفتة"), option("ستيك")] }] }] },
        { key: "premium", products: [{ optionGroups: [{ key: "proteins", options: [option("سالمون"), option("كفتة")] }] }] },
        { key: "carbs", products: [{ optionGroups: [{ key: "carbs", options: [option("رز برياني"), option("خضار مشوي")] }] }] },
        { key: "ready", products: [{ optionGroups: [{ key: "sauces", options: [option("صوص")] }] }] },
      ],
    },
  },
};

const printedSlip = () => {
  let text = "";
  vi.mocked(window.print).mockImplementation(() => {
    text = document.getElementById("delivery-slip-print-host")?.textContent ?? "";
  });
  return () => text;
};

beforeEach(() => {
  vi.stubGlobal("print", vi.fn());
  vi.spyOn(axios, "get").mockResolvedValue({ data: menuResponse });
});
afterEach(() => {
  window.dispatchEvent(new Event("afterprint"));
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
    const printed = printedSlip();
    render(table(true));
    await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
    expect(window.print).toHaveBeenCalledTimes(1);
    for (const text of ["عميل تجريبي", "+966500000000", "عدد الأصناف: 5", "اختيار الشيف", "بروتين بار", "الصفا"]) {
      expect(printed()).toContain(text);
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

  it("reads protein and carb names from the customer menu", () => {
    expect(readDeliverySlipMealMenu(menuResponse)).toEqual({
      proteins: ["كفتة", "ستيك", "سالمون"],
      carbs: ["رز برياني", "خضار مشوي"],
    });
    expect(readDeliverySlipMealMenu(null)).toEqual({ proteins: [], carbs: [] });
  });

  it("prints the picked meals, leaves the rest as chef choice, and saves nothing", async () => {
    const post = vi.spyOn(axios.Axios.prototype, "request");
    const printed = printedSlip();
    render(table(true));
    await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    const meal = within(screen.getByRole("group", { name: "الوجبة 1" }));
    await meal.findByRole("option", { name: "كفتة" });
    await userEvent.selectOptions(meal.getByLabelText("البروتين"), "كفتة");
    await userEvent.selectOptions(meal.getByLabelText("الكارب"), "رز برياني");
    await userEvent.selectOptions(meal.getByLabelText("كارب ثانٍ"), "خضار مشوي");
    await userEvent.click(screen.getByRole("button", { name: "طباعة" }));

    expect(printed()).toContain("كفتة + رز برياني + خضار مشوي");
    expect(printed()).toContain("اختيار الشيف");
    expect(printed()).toContain("عدد الأصناف: 5");
    expect(post).not.toHaveBeenCalled();
    // The menu endpoint rejects dashboard tokens; none may be sent.
    expect(vi.mocked(axios.get).mock.calls[0][1]?.headers).toBeUndefined();
  });

  it("still prints when the menu cannot be loaded", async () => {
    vi.mocked(axios.get).mockRejectedValue(new Error("offline"));
    const printed = printedSlip();
    render(table(true));
    await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    await screen.findByRole("alert", {}, { timeout: 4000 });
    await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
    expect(printed()).toContain("اختيار الشيف");
  });

  it("prints straight away when every meal is already chosen", async () => {
    const item = deliveryItem({
      kitchen: {
        version: "v2", mealCount: 1, addonGroups: [], warnings: [],
        cards: [{ id: "m", type: "standard_meal", title: { ar: "ستيك + رز" }, quantity: 1 }],
      },
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OperationsQueueTable items={[item]} isPending={false} onAction={vi.fn()} showDeliveryPreparation />
      </QueryClientProvider>
    );
    await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  describe("add-on subscriptions", () => {
    const plan = (id: string, ar: string, extra: Record<string, unknown> = {}) => ({
      addonPlanId: id, balanceBucketId: `b-${id}`, labelI18n: { ar }, quantityPerDay: 1,
      selectedTodayQty: 0, remainingQty: 5,
      products: [{ productId: "1", name: `${ar} أول` }, { productId: "2", name: `${ar} ثانٍ` }],
      ...extra,
    });
    const kitchen = (addonGroups: unknown[]) => ({ version: "v2", mealCount: 1, cards: [chefCard("a")], addonGroups, warnings: [] });
    const group = (id: string | null, ar: string, name: string, quantity = 1) =>
      ({ addonPlanId: id, labelI18n: { ar }, items: [{ name, quantity }] });

    it("lists chosen snacks and juices, and flags subscriptions with nothing chosen", () => {
      const slip = buildDeliverySlip(deliveryItem({
        addonPlans: [plan("juice", "عصير", { selectedTodayQty: 1 }), plan("snack", "سناك")],
        kitchen: kitchen([group("juice", "عصير", "عصير برتقال")]),
      }));
      expect(slip.addons).toEqual([{ name: "عصير برتقال", quantity: 1, details: ["عصير"] }]);
      expect(slip.unnamedAddons).toEqual(["سناك"]);
      // The courier counts the bag: only named items are in it.
      expect(slip.itemCount).toBe(2);
    });

    it("flags a reservation the server counts but does not list, not a used-up balance", () => {
      const slip = buildDeliverySlip(deliveryItem({
        addonPlans: [
          plan("juice", "عصير", { selectedTodayQty: 1, remainingQty: 0 }),
          plan("snack", "سناك", { remainingQty: 0 }),
        ],
        kitchen: kitchen([]),
      }));
      expect(slip.unnamedAddons).toEqual(["عصير"]);
    });

    it("asks only for the portions still missing", () => {
      const item = deliveryItem({
        addonPlans: [plan("juice", "عصير", { quantityPerDay: 3, selectedTodayQty: 1 })],
        kitchen: kitchen([group("juice", "عصير", "عصير برتقال")]),
      });
      expect(getPendingSlipAddons(item)).toHaveLength(2);
    });

    it("does not print a catalog key as the label of a one-time extra", () => {
      const slip = buildDeliverySlip(deliveryItem({ kitchen: kitchen([group(null, "orange_juice", "عصير برتقال")]) }));
      expect(slip.addons[0].details).toEqual([]);
    });

    it("prints the juice named in the dialog as an item and leaves the snack flagged", async () => {
      const printed = printedSlip();
      render(
        <QueryClientProvider client={new QueryClient()}>
          <OperationsQueueTable
            items={[deliveryItem({
              id: "addon-day", subscriptionId: "sub-9", kitchen: kitchen([]),
              addonPlans: [plan("juice", "عصير"), plan("snack", "سناك")],
            })]}
            isPending={false} onAction={vi.fn()} showDeliveryPreparation
          />
        </QueryClientProvider>
      );
      await userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
      const form = within(screen.getByRole("group", { name: "اشتراكات إضافية لم يُحدد صنفها" }));
      await userEvent.selectOptions(form.getByLabelText("عصير"), "عصير أول");
      await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
      expect(printed()).toContain("عصير أول");
      expect(printed()).toContain("عدد الأصناف: 2");
      expect(printed()).toMatch(/لم يُحدد صنفها اليومسناكحساسية/);
    });
  });

  describe("another day of the same subscription", () => {
    const dayRow = (id: string, date: string, extra: Record<string, unknown> = {}) =>
      rawDelivery({
        id, entityId: id, subscriptionId: "sub-1",
        fulfillment: { type: "home_delivery", delivery: { date, window: "10:00-12:00", address: { line1: `عنوان ${date}` } } },
        ...extra,
      });
    const boardFor = (raw: Record<string, unknown>) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>
        <OperationsQueueTable
          items={getAllDeliveryOperationItems([normalizeOperationsQueueItem(raw)])}
          isPending={false} onAction={vi.fn()} showDeliveryPreparation
        />
      </QueryClientProvider>
    );
    const openSlip = () => userEvent.click(screen.getByRole("button", { name: "طباعة للمندوب" }));
    const pick = async (protein: string) => {
      const meal = within(await screen.findByRole("group", { name: "الوجبة 1" }));
      await meal.findByRole("option", { name: protein });
      await userEvent.selectOptions(meal.getByLabelText("البروتين"), protein);
    };

    it("prints a future and a past day with that day's own data and meals", async () => {
      const get = vi.spyOn(api, "get").mockImplementation(async (_url, config) => {
        const date = config?.params.date;
        return { data: { status: true, data: [
          dayRow(`other-${date}`, date, { subscriptionId: "sub-2", customer: { name: "عميل آخر" } }),
          dayRow(`d-${date}`, date),
        ] } };
      });
      const post = vi.spyOn(api, "request");
      const printed = printedSlip();
      render(boardFor(dayRow("d-2026-12-27", "2026-12-27")));

      await openSlip();
      await pick("كفتة");
      await userEvent.click(screen.getByRole("button", { name: "اليوم التالي" }));
      await screen.findByRole("group", { name: "الوجبة 1" });
      expect(screen.getAllByLabelText<HTMLSelectElement>("البروتين")[0].value).toBe("");
      await pick("سالمون");
      await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
      expect(get).toHaveBeenCalledWith("/api/dashboard/ops/list", { params: { date: "2026-12-28" } });
      expect(printed()).toContain("2026-12-28");
      expect(printed()).toContain("عنوان 2026-12-28");
      expect(printed()).toContain("سالمون");
      expect(printed()).not.toContain("كفتة");
      expect(printed()).not.toContain("عميل آخر");

      // Reopening starts on the card's own day, with the meals picked for it.
      await openSlip();
      expect(screen.getAllByLabelText<HTMLSelectElement>("البروتين")[0].value).toBe("كفتة");
      await userEvent.click(screen.getByRole("button", { name: "اليوم السابق" }));
      await screen.findByRole("group", { name: "الوجبة 1" });
      await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
      expect(printed()).toContain("2026-12-26");
      expect(post).not.toHaveBeenCalled();
    });

    it("keeps the picked meals after the board moves to that day", async () => {
      vi.spyOn(api, "get").mockResolvedValue({ data: { status: true, data: [dayRow("keep-2", "2026-12-30")] } });
      const printed = printedSlip();
      const first = render(boardFor(dayRow("keep-1", "2026-12-29")));
      await openSlip();
      await userEvent.click(screen.getByRole("button", { name: "اليوم التالي" }));
      await pick("ستيك");
      first.unmount();

      render(boardFor(dayRow("keep-2", "2026-12-30")));
      await openSlip();
      await userEvent.click(screen.getByRole("button", { name: "طباعة" }));
      expect(printed()).toContain("ستيك");
    });

    it("does not print a day the customer has no delivery on, or that failed to load", async () => {
      const get = vi.spyOn(api, "get").mockResolvedValue({ data: { status: true, data: [] } });
      render(boardFor(dayRow("d1", "2026-12-27")));
      await openSlip();
      await userEvent.click(screen.getByRole("button", { name: "اليوم التالي" }));
      expect(await screen.findByText(/لا يوجد توصيل مسجل/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "طباعة" })).toBeNull();

      get.mockRejectedValue(new Error("offline"));
      await userEvent.click(screen.getByRole("button", { name: "اليوم التالي" }));
      expect(await screen.findByText(/تعذر تحميل توصيل هذا اليوم/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "طباعة" })).toBeNull();
    });
  });
});
