// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/apis", () => ({ default: api }));
vi.mock("sonner", () => ({ toast }));

import { MealPlannerLiveItemsPanel } from "../src/components/pages/menu/meal-builder/MealPlannerLiveItemsPanel";
import { issueText } from "../src/components/pages/menu/meal-builder/mealPlannerV2Utils";

const ROUTE = "/api/dashboard/meal-builder/live-items";

function item(id: string, ar: string, patch = {}) {
  return {
    id,
    type: "option",
    key: id,
    name: { ar, en: id },
    imageUrl: "",
    isOpen: true,
    closedReasons: [],
    ...patch,
  };
}

function menu() {
  return {
    published: true,
    hasUnpublishedChanges: false,
    cards: [
      {
        key: "chicken",
        title: { ar: "دجاج", en: "Chicken" },
        role: "protein",
        canAdd: true,
        items: [
          item("bbq", "دجاج باربكيو"),
          item("grilled", "دجاج مشوي", {
            isOpen: false,
            closedReasons: ["UNAVAILABLE"],
          }),
        ],
        addable: [],
      },
      {
        key: "carbs",
        title: { ar: "الكارب", en: "Carbs" },
        role: "carbs",
        canAdd: true,
        items: [item("rice", "أرز أبيض")],
        addable: [{ id: "pasta", key: "pasta", name: { ar: "مكرونة", en: "Pasta" } }],
      },
    ],
  };
}

function renderPanel(canWrite = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const onItemAdded = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MealPlannerLiveItemsPanel canWrite={canWrite} onItemAdded={onItemAdded} />
    </QueryClientProvider>
  );
  return { invalidate, onItemAdded };
}

beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(async () => ({ data: { status: true, data: menu() } }));
});
afterEach(() => cleanup());

describe("live items panel", () => {
  it("closes an item with one switch and refreshes the customer preview", async () => {
    const closed = item("bbq", "دجاج باربكيو", {
      isOpen: false,
      closedReasons: ["CLOSED_FOR_SUBSCRIPTION"],
    });
    api.patch.mockResolvedValue({ data: { status: true, data: closed } });
    const { invalidate } = renderPanel();
    const toggle = await screen.findByRole("switch", { name: "قفل دجاج باربكيو" });
    api.get.mockImplementation(async () => {
      const data = menu();
      data.cards[0].items[0] = closed;
      return { data: { status: true, data } };
    });

    fireEvent.click(toggle);

    expect(
      await screen.findByRole("switch", { name: "فتح دجاج باربكيو" })
    ).not.toBeChecked();
    expect(api.patch).toHaveBeenCalledWith(`${ROUTE}/option/bbq`, { isOpen: false });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["subscriptions.meal-planner-menu"],
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["menu.options"] });
  });

  it("keeps the item open and says why when closing fails", async () => {
    api.patch.mockRejectedValue(new Error("network"));
    renderPanel();
    fireEvent.click(await screen.findByRole("switch", { name: "قفل دجاج باربكيو" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole("switch", { name: "قفل دجاج باربكيو" })).toBeChecked();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("finds an item by name and shows why an item is closed", async () => {
    renderPanel();
    await screen.findByText("أرز أبيض");
    fireEvent.change(screen.getByLabelText("ابحث عن صنف"), {
      target: { value: "مشوي" },
    });
    expect(screen.queryByText("أرز أبيض")).not.toBeInTheDocument();
    expect(screen.getByText("غير متوفر في المنيو كله")).toBeInTheDocument();
  });

  it("adds an existing carb in one step", async () => {
    api.post.mockResolvedValue({
      data: { status: true, data: item("pasta", "مكرونة") },
    });
    const { onItemAdded } = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "إضافة صنف إلى الكارب" }));
    fireEvent.click(screen.getByRole("button", { name: "إضافة مكرونة" }));

    await waitFor(() => expect(onItemAdded).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(ROUTE, {
      sectionKey: "carbs",
      optionId: "pasta",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("creates a new carb with its nutrition and never offers a duplicate name", async () => {
    api.post.mockResolvedValue({
      data: { status: true, data: item("sweet", "بطاطا حلوة") },
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "إضافة صنف إلى الكارب" }));
    const name = screen.getByLabelText("اسم الصنف");

    fireEvent.change(name, { target: { value: "أرز أبيض" } });
    expect(screen.queryByText("صنف جديد")).not.toBeInTheDocument();
    fireEvent.change(name, { target: { value: "مكرونة" } });
    expect(screen.queryByText("صنف جديد")).not.toBeInTheDocument();

    fireEvent.change(name, { target: { value: " بطاطا حلوة " } });
    fireEvent.change(screen.getByLabelText("السعرات"), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: /كصنف جديد/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(ROUTE, {
        sectionKey: "carbs",
        name: { ar: "بطاطا حلوة" },
        nutrition: { calories: 90 },
      })
    );
  });

  it("is read only without write access", async () => {
    renderPanel(false);
    expect(await screen.findByRole("switch", { name: "قفل أرز أبيض" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /إضافة صنف/ })).not.toBeInTheDocument();
  });

  it("names the closed item in the publish review", () => {
    expect(
      issueText({
        code: "MEAL_BUILDER_ITEM_CLOSED",
        message: "Item is closed",
        itemName: { ar: "دجاج باربكيو" },
      })
    ).toContain("دجاج باربكيو");
  });
});
