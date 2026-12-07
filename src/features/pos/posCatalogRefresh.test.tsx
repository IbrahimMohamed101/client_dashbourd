// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POS_CATALOG_POLL_MS, posCatalogRefetchInterval, setPosPaymentOpen } from "./posCatalogRefresh";
import { categories, previewProducts } from "./previewCatalog";
import { PosWorkspace } from "./PosWorkspace";

vi.mock("@/components/ui/sidebar", () => ({
  SidebarTrigger: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type="button" {...props}>القائمة</button>
  ),
}));
vi.mock("./quoteApi", () => ({ fetchPosQuote: vi.fn() }));

const catalog = { revision: 1, categories: [...categories], products: previewProducts };
const repriced = {
  ...catalog, revision: 2,
  products: previewProducts.map((item) => item.id !== "water" ? item : {
    ...item, variants: item.variants.map((v) => ({ ...v, prices: { ...v.prices, restaurant: 450 } })),
  }),
};

describe("POS new menu version notice", () => {
  afterEach(() => { setPosPaymentOpen(false); window.localStorage.clear(); window.sessionStorage.clear(); });

  it("polls every minute, but never while the payment dialog is open", () => {
    expect(posCatalogRefetchInterval()).toBe(POS_CATALOG_POLL_MS);
    setPosPaymentOpen(true);
    expect(posCatalogRefetchInterval()).toBe(false);
    setPosPaymentOpen(false);
    expect(posCatalogRefetchInterval()).toBe(POS_CATALOG_POLL_MS);
  });

  it("announces a newly published menu on an empty cart and can be dismissed", async () => {
    const user = userEvent.setup();
    const view = render(<PosWorkspace catalog={catalog} />);
    expect(screen.queryByText(/تم نشر منيو جديد/)).not.toBeInTheDocument();
    view.rerender(<PosWorkspace catalog={repriced} />);
    const notice = screen.getByText(/تم نشر منيو جديد \(نسخة 2\)/).closest("[role=status]") as HTMLElement;
    expect(notice).toBeInTheDocument();
    await user.click(within(notice).getByRole("button", { name: "تمام" }));
    expect(screen.queryByText(/تم نشر منيو جديد/)).not.toBeInTheDocument();
  });

  it("with items in the cart, the re-price review comes first, then the notice", async () => {
    const user = userEvent.setup();
    const view = render(<PosWorkspace catalog={catalog} />);
    await user.type(screen.getByRole("searchbox", { name: "ابحث عن صنف" }), "مياه");
    await user.click(screen.getByRole("button", { name: /مياه/ }));
    view.rerender(<PosWorkspace catalog={repriced} />);
    const review = within(screen.getByRole("status", { name: "مراجعة اختلاف أسعار المنيو" }));
    expect(screen.queryByText(/تم نشر منيو جديد/)).not.toBeInTheDocument();
    await user.click(review.getByRole("button", { name: "تأكيد الأسعار الجديدة" }));
    expect(screen.getByText(/تم نشر منيو جديد \(نسخة 2\)/)).toBeInTheDocument();
    expect(screen.getByText(/أسعار السلة الحالية اتأكدت/)).toBeInTheDocument();
  });

  it("does not announce on first load or when the same revision is refetched", () => {
    const view = render(<PosWorkspace catalog={catalog} />);
    view.rerender(<PosWorkspace catalog={{ ...catalog }} />);
    expect(screen.queryByText(/تم نشر منيو جديد/)).not.toBeInTheDocument();
  });
});
