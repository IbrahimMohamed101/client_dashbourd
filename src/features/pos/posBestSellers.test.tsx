// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeBestSellers, resetBestSellerCache } from "./posBestSellers";
import { listPosSales, type PosInvoice } from "./financialApi";
import { categories, previewProducts } from "./previewCatalog";
import { PosWorkspace } from "./PosWorkspace";

vi.mock("@/components/ui/sidebar", () => ({
  SidebarTrigger: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" {...props}>القائمة</button>
  ),
}));
vi.mock("./quoteApi", () => ({ fetchPosQuote: vi.fn() }));
vi.mock("./financialApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./financialApi")>()),
  listPosSales: vi.fn(),
  fetchFinancialQuote: vi.fn().mockRejectedValue(new Error("offline")),
}));

const NOW = Date.parse("2026-12-07T12:00:00.000Z");
function sale(issuedAt: string, lines: { productId: string; variantId: string; quantity: number; parentLineId?: string | null }[]) {
  return {
    issuedAt,
    lines: lines.map((line, index) => ({ id: "i" + index, kind: line.parentLineId ? "addon" : "product",
      parentLineId: line.parentLineId ?? null, ...line })),
  } as unknown as PosInvoice;
}
const catalog = { revision: 1, categories: [...categories], products: previewProducts };

describe("POS best sellers", () => {
  beforeEach(() => { resetBestSellerCache(); vi.mocked(listPosSales).mockReset(); window.localStorage.clear(); window.sessionStorage.clear(); });

  it("ranks product+size by quantity over the last 14 days, ignoring add-ons and old sales", () => {
    const invoices = [
      sale("2026-12-06T10:00:00.000Z", [
        { productId: "water", variantId: "bottle", quantity: 3 },
        { productId: "butter", variantId: "150", quantity: 2 },
        { productId: "extra-chicken", variantId: "portion", quantity: 9, parentLineId: "i1" },
      ]),
      sale("2026-12-05T10:00:00.000Z", [{ productId: "butter", variantId: "150", quantity: 2 }]),
      sale("2026-10-01T10:00:00.000Z", [{ productId: "brownie", variantId: "portion", quantity: 50 }]),
    ];
    const top = computeBestSellers(invoices, previewProducts, "restaurant", { now: NOW });
    expect(top.map((item) => [item.product.id, item.variant.id, item.sold])).toEqual([
      ["butter", "150", 4], ["water", "bottle", 3],
    ]);
  });

  it("drops items that are not priced on the selected channel", () => {
    const invoices = [sale("2026-12-06T10:00:00.000Z", [{ productId: "tikka", variantId: "200", quantity: 5 }])];
    expect(computeBestSellers(invoices, previewProducts, "restaurant", { now: NOW })).toHaveLength(1);
    expect(computeBestSellers(invoices, previewProducts, "keeta", { now: NOW })).toHaveLength(0);
  });

  it("shows a one-tap strip that adds the best-selling size directly", async () => {
    vi.mocked(listPosSales).mockResolvedValue([
      sale(new Date().toISOString(), [{ productId: "butter", variantId: "150", quantity: 4 }]),
    ]);
    const user = userEvent.setup();
    render(<PosWorkspace catalog={catalog} />);
    const strip = within(await screen.findByRole("group", { name: "الأكثر مبيعًا" }));
    await user.click(strip.getByRole("button", { name: /دجاج بالزبدة · 150 جم/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const cart = within(screen.getByRole("complementary", { name: "السلة التجريبية" }));
    expect(cart.getByRole("listitem")).toHaveTextContent(/دجاج بالزبدة.*150 جم/);
    expect(cart.getByRole("listitem")).toHaveTextContent("32.00");
  });

  it("hides the strip when there are no sales or the invoices API fails", async () => {
    vi.mocked(listPosSales).mockRejectedValue(new Error("403"));
    render(<PosWorkspace catalog={catalog} />);
    await screen.findByRole("searchbox", { name: "ابحث عن صنف" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("group", { name: "الأكثر مبيعًا" })).not.toBeInTheDocument();
  });
});
