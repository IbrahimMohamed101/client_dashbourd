import type { PublishedPosCatalog } from "./catalogApi";
import type { PosInvoice } from "./financialApi";
import { previewUnitPrice, type Addon, type Product, type Variant } from "./previewCatalog";
import { visibleSaleChannels } from "./posSaleChannels";
import { cartLineId, currentLine, MAX_CART_LINES, MAX_LINE_QUANTITY,
  type PosCartDraft, type PosCartLine } from "./posCartDraft";

/**
 * The invoice's items as a fresh cart, at today's menu and prices. Discounts and
 * the staff benefit are not copied: the server decides those on the new sale.
 */
export function cartFromInvoice(invoice: PosInvoice, catalog: PublishedPosCatalog): {
  draft: PosCartDraft; unavailable: string[];
} {
  const channel = visibleSaleChannels(catalog).some(entry => entry.id === invoice.channel)
    ? invoice.channel : "restaurant";
  const lines: PosCartLine[] = [];
  const unavailable: string[] = [];
  for (const sold of invoice.lines.filter(line => !line.parentLineId)) {
    const addons = invoice.lines.filter(line => line.parentLineId === sold.id).map(addon => ({
      id: addon.productId, name: addon.name, prices: {},
      quantity: addon.perMealAddonQuantity ?? Math.max(1, Math.round(addon.quantity / sold.quantity)),
    })) as Addon[];
    const selection = {
      product: { id: sold.productId } as Product, variant: { id: sold.variantId } as Variant, addons,
    };
    const line = currentLine({ ...selection, id: cartLineId(selection), quantity: sold.quantity }, catalog);
    const same = line && lines.find(item => item.id === line.id);
    const sellable = line && previewUnitPrice(line.variant, line.addons, channel) !== null
      && (same ? same.quantity : 0) + line.quantity <= MAX_LINE_QUANTITY
      && (same || lines.length < MAX_CART_LINES);
    if (!sellable) unavailable.push(sold.name + (sold.variantLabel ? " — " + sold.variantLabel : ""));
    else if (same) same.quantity += line.quantity;
    else lines.push(line);
  }
  return { draft: { revision: catalog.revision, channel, serviceMode: "restaurant", lines }, unavailable };
}
