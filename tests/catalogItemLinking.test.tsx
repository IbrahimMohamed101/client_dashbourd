// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CatalogItemField } from "../src/components/pages/menu/catalog-items/CatalogItemField";
import { normalizeProductsResponse } from "../src/utils/menuResponseNormalizers";
import {
  toCreateMenuProductPayload,
  toUpdateMenuProductPayload,
} from "../src/utils/menuPayloadMappers";
import menuProductSchema from "../src/lib/validations/menuProductSchema";
import type { CatalogItem } from "../src/types/catalogItemTypes";

const { fetchCatalogItems, createCatalogItem, DuplicateError } = vi.hoisted(() => {
  class DuplicateError extends Error {
    duplicates: unknown[];
    constructor(duplicates: unknown[]) {
      super("CATALOG_ITEM_DUPLICATE");
      this.duplicates = duplicates;
    }
  }
  return {
    fetchCatalogItems: vi.fn(),
    createCatalogItem: vi.fn(),
    DuplicateError,
  };
});

vi.mock("../src/utils/fetchCatalogItems", () => ({
  fetchCatalogItems,
  createCatalogItem,
  CatalogItemDuplicateError: DuplicateError,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const item = (over: Partial<CatalogItem>): CatalogItem => ({
  id: "ci-1",
  key: "tiramisu",
  nameI18n: { ar: "تيراميسو", en: "Tiramisu" },
  itemKind: "dessert",
  nutrition: { calories: 410, proteinGrams: 6, carbsGrams: 45, fatGrams: 22 },
  isActive: true,
  isAvailable: true,
  linkedProductsCount: 0,
  linkedOptionsCount: 0,
  usageCount: 0,
  ...over,
});

function renderField(props: Partial<React.ComponentProps<typeof CatalogItemField>>) {
  const onChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CatalogItemField value="" onChange={onChange} {...props} />
    </QueryClientProvider>
  );
  return onChange;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("catalog item linking", () => {
  it("normalizes nutritionStatus, catalogItem and the summary from the products list", () => {
    const res = normalizeProductsResponse({
      status: true,
      data: {
        items: [
          {
            id: "p1",
            key: "p1",
            name: { ar: "أ", en: "a" },
            catalogItemId: "ci-1",
            nutritionStatus: "incomplete",
            catalogItem: { id: "ci-1", key: "k", nutrition: { calories: 0 } },
          },
        ],
        pagination: { page: 1, limit: 10, total: 1, pages: 1 },
        nutritionSummary: { missing: 37, incomplete: 5, complete: 95, total: 137 },
      },
    });
    expect(res.data.items[0].nutritionStatus).toBe("incomplete");
    expect(res.data.items[0].catalogItem?.id).toBe("ci-1");
    expect(res.nutritionSummary?.missing).toBe(37);
  });

  it("sends catalogItemId in product payloads only when one is chosen", () => {
    const base = {
      categoryId: "c1",
      name: { ar: "س", en: "s" },
      description: { ar: "", en: "" },
      pricingModel: "fixed" as const,
      priceSar: 10,
    };
    const without = menuProductSchema.parse(base);
    expect(toCreateMenuProductPayload(without)).not.toHaveProperty("catalogItemId");
    const withLink = menuProductSchema.parse({ ...base, catalogItemId: "ci-9" });
    expect(toCreateMenuProductPayload(withLink).catalogItemId).toBe("ci-9");
    expect(toUpdateMenuProductPayload(withLink).catalogItemId).toBe("ci-9");
  });

  it("locks the link once a real record is saved, but not for an empty auto-created one", async () => {
    fetchCatalogItems.mockResolvedValue({
      status: true,
      data: [
        item({ id: "real", nutrition: { calories: 300, proteinGrams: 0, carbsGrams: 0, fatGrams: 0 } }),
        item({
          id: "placeholder",
          key: "croissant",
          nameI18n: { ar: "كرواسون", en: "Croissant" },
          autoCreated: true,
          nutritionStatus: "incomplete",
          nutrition: { calories: 0, proteinGrams: 0, carbsGrams: 0, fatGrams: 0 },
        }),
      ],
    });

    renderField({ value: "real", persistedId: "real" });
    expect(await screen.findByText("الربط ثابت بعد أول تعيين", { exact: false })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/ابحث عن سجل/)).not.toBeInTheDocument();
    cleanup();

    renderField({ value: "placeholder", persistedId: "placeholder" });
    expect(await screen.findByText("بيانات ناقصة")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/ابحث عن سجل/)).toBeInTheDocument();
  });

  it("offers linking to the existing record when a duplicate is detected", async () => {
    fetchCatalogItems.mockResolvedValue({ status: true, data: [] });
    const existing = { ...item({ id: "orphan" }), matchedBy: ["name.ar"] };
    createCatalogItem.mockRejectedValueOnce(new DuplicateError([existing]));
    const user = userEvent.setup();
    const onChange = renderField({ defaultName: { ar: "تيراميسو", en: "Tiramisu" } });

    await user.click(await screen.findByRole("button", { name: /سجل جديد/ }));
    await user.click(await screen.findByRole("button", { name: "إنشاء السجل" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("يوجد سجل بنفس الاسم أو المفتاح");
    expect(createCatalogItem).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: /ربط بهذا السجل/ }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("orphan"));
  });
});
