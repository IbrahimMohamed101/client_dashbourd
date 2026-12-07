import { useEffect, useState } from "react";
import { listPosSales, type PosInvoice } from "./financialApi";
import type { Channel, Product, Variant } from "./previewCatalog";

export type BestSeller = { product: Product; variant: Variant; sold: number };

const WINDOW_DAYS = 14;
const CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Best sellers from real issued invoices (main lines only, not add-ons),
 * grouped by product + size. Only items sellable right now on the chosen
 * channel are returned, so a quick tap never adds an unpriced item.
 */
export function computeBestSellers(
  invoices: readonly PosInvoice[], products: readonly Product[], channel: Channel,
  { limit = 8, now = Date.now() }: { limit?: number; now?: number } = {},
): BestSeller[] {
  const since = now - WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const totals = new Map<string, number>();
  for (const invoice of invoices) {
    const issued = Date.parse(invoice.issuedAt);
    if (Number.isFinite(issued) && issued < since) continue;
    for (const line of invoice.lines ?? []) {
      if (line.parentLineId || line.kind === "addon") continue;
      const key = line.productId + "\u0000" + line.variantId;
      totals.set(key, (totals.get(key) ?? 0) + line.quantity);
    }
  }
  const result: BestSeller[] = [];
  for (const [key, sold] of totals) {
    const [productId, variantId] = key.split("\u0000");
    const product = products.find((item) => item.id === productId);
    const variant = product?.variants.find((item) => item.id === variantId);
    if (!product || !variant || product.active === false || variant.prices[channel] == null) continue;
    if (product.category === "addons" && product.sellStandalone !== true) continue;
    result.push({ product, variant, sold });
  }
  return result
    .sort((a, b) => b.sold - a.sold || a.product.name.localeCompare(b.product.name, "ar"))
    .slice(0, limit);
}

let cache: { at: number; invoices: PosInvoice[] } | null = null;
let inFlight: Promise<PosInvoice[]> | null = null;

/** Test hook: forget cached invoices. */
export function resetBestSellerCache() { cache = null; inFlight = null; }

/** Record a sale made on this till so the strip updates without refetching. */
export function rememberIssuedSale(invoice: PosInvoice) {
  if (cache) cache = { ...cache, invoices: [invoice, ...cache.invoices] };
}

const EMPTY: PosInvoice[] = [];

/**
 * Loads recent invoices at most once per 10 minutes per page load. Any
 * failure (offline, permission) hides the strip; it never blocks selling.
 * `refreshKey` changes after each sale so the strip picks up that sale.
 */
export function useRecentInvoices(refreshKey: number): readonly PosInvoice[] {
  const [, setLoadedAt] = useState(0);
  useEffect(() => {
    if (cache && Date.now() - cache.at < CACHE_TTL_MS) return;
    let active = true;
    inFlight ??= listPosSales().then((data) => {
      cache = { at: Date.now(), invoices: Array.isArray(data) ? data : [] };
      return cache.invoices;
    }).finally(() => { inFlight = null; });
    inFlight.then(() => { if (active) setLoadedAt(Date.now()); }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshKey]);
  return cache?.invoices ?? EMPTY;
}
