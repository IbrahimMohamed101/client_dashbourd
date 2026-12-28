import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Banknote, BellRing, Check, Loader2, Minus, Plus, Search, ShoppingBasket, Smartphone, Pencil, Tag, Trash2, Undo2, UserRound, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatPreviewAmount,
  previewUnitPrice,
  type Addon,
  type Category,
  type Channel,
  type Product,
  type Variant,
} from "./previewCatalog";
import type { PublishedPosCatalog } from "./catalogApi";
import { channelAccentStyle, visibleSaleChannels, readLastPosChannel, rememberPosChannel } from "./posSaleChannels";
import { fetchPosQuote, type PosQuote } from "./quoteApi";
import { validatePosCheckoutReview } from "./checkoutReview";
import { PosFinancialCheckout } from "./PosFinancialCheckout";
import { PosInvoiceReceipt } from "./PosInvoiceReceipt";
import { PosStaffPicker } from "./PosStaffPicker";
import { staffMealAvailable, staffMealStatus, type StaffPick } from "./staffApi";
import { PosDiscountEditor } from "./PosDiscountEditor";
import { readAutoPrint } from "./posPrintSettings";
import { computeBestSellers, rememberIssuedSale, useRecentInvoices } from "./posBestSellers";
import { setPosPaymentOpen } from "./posCatalogRefresh";
import { financeQuoteErrorMessage } from "./posQuoteErrors";
import { toPosDiscount, type PosDiscountInput } from "./posDiscountMath";
import { fetchFinancialQuote, type PosFinanceQuote, type PosFinanceQuoteRequest, type PosInvoice } from "./financialApi";
import { validateFinancialQuote } from "./financialReview";
import { parseApiError } from "@/lib/apiErrors";
import {
  cartLineId, readPosCartDraft, writePosCartDraft,
  MAX_CART_LINES, MAX_LINE_QUANTITY,
  type PosSelection, type PosCartLine,
} from "./posCartDraft";

type Selection = PosSelection;
type CartLine = PosCartLine;

function defaultVariant(product: Product, channel: Channel): Variant | undefined {
  const priced = product.variants.filter((item) => item.prices[channel] != null);
  // Manager-published POS choice wins, when priceable for the chosen channel.
  if (product.defaultVariantId) {
    return priced.find((item) => item.id === product.defaultVariantId) ?? priced[0];
  }
  // 150g fallback is for meals only, never beverages such as 150ml.
  if (product.category === "meals") {
    return priced.find((item) => item.id === "150" || /(^|\D)150\s*(?:جم|g(?:ram)?s?)(?:$|\b)/i.test(item.label))
      ?? priced[0];
  }
  return priced[0];
}


// Cashiers type fast: treat أ/إ/آ/ا, ة/ه and ى/ي as the same letter, ignore tashkeel.
function normalizeArabic(value: string) {
  return value
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();
}

// Called only from event handlers; kept outside the component for render purity.
function undoDeadline() {
  return Date.now() + 5000;
}

type UndoState = { previous: CartLine[]; revision: number; channel: string; expiresAt: number; kind?: "channel" | "removal" };

function cartTotal(cart: CartLine[], channel: Channel) {
  let total = 0;
  for (const line of cart) {
    const price = previewUnitPrice(line.variant, line.addons, channel);
    if (price === null) return null;
    total += price * line.quantity;
  }
  return total;
}

function ProductOptions({
  product,
  channel,
  availableAddons,
  onClose,
  onAdd,
  initial,
}: {
  product: Product;
  channel: Channel;
  availableAddons: Addon[];
  onClose: () => void;
  onAdd: (selection: Selection, quantity: number) => void;
  initial?: CartLine;
}) {
  const [variant, setVariant] = useState(() =>
    initial ? product.variants.find((item) => item.id === initial.variant.id)
      ?? defaultVariant(product, channel) : defaultVariant(product, channel)
  );
  const [addons, setAddons] = useState<Addon[]>(() =>
    initial?.addons.map((old): Addon | null => {
      const found = availableAddons.find((item) => item.id === old.id);
      return found ? { ...found, quantity: old.quantity ?? 1 } : null;
    }).filter((item): item is Addon => item != null) ?? []
  );
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const amount = variant ? previewUnitPrice(variant, addons, channel) : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent dir="rtl" className="text-right" showCloseButton={false}>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm"
            className="absolute top-3 left-3 sm:top-4 sm:left-4" aria-label="إغلاق النافذة">
            <X aria-hidden="true" />
          </Button>
        </DialogClose>
        <DialogHeader>
          <DialogTitle className="text-xl">{product.name}</DialogTitle>
          <DialogDescription>
            {initial ? "عدّل الحجم أو الإضافات واحفظ." : "الحجم المختار جاهز — اضغط إضافة أو غيّر الاختيارات."}
          </DialogDescription>
        </DialogHeader>
        <div
          role="group"
          aria-label="حجم الصنف"
          className="grid grid-cols-3 gap-2"
        >
          {product.variants.map((option) => (
            <Button
              key={option.id}
              type="button"
              variant={variant === option ? "default" : "outline"}
              aria-pressed={variant === option}
              disabled={option.prices[channel] == null}
              className="h-auto min-h-14 flex-col gap-1 py-2 whitespace-normal"
              onClick={() => setVariant(option)}
            >
              {option.label}
              <span className="text-xs">
                {option.prices[channel] == null
                  ? "غير مسعّر"
                  : formatPreviewAmount(option.prices[channel])}
              </span>
            </Button>
          ))}
        </div>
        {product.hasAddons && availableAddons.length > 0 && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-semibold">الإضافات الاختيارية</legend>
            {availableAddons.map((addon) => {
              const price = addon.prices[channel];
              const chosen = addons.find((item) => item.id === addon.id);
              const selected = Boolean(chosen);
              const addonQuantity = chosen?.quantity ?? 1;
              return (
                <div key={addon.id} className="rounded-lg border p-1">
                  <Button type="button" variant={selected ? "secondary" : "outline"}
                    aria-pressed={selected}
                    disabled={price == null || (!selected && addons.length >= 10)}
                    className={"min-h-12 w-full justify-between border-2 " + (
                      selected ? "border-primary bg-primary/10 font-semibold text-foreground"
                        : "border-transparent"
                    )}
                    onClick={() => setAddons(current =>
                      current.some(item => item.id === addon.id)
                        ? current.filter(item => item.id !== addon.id)
                        : [...current, { ...addon, quantity: 1 }])}>
                    <span className="flex min-w-0 items-center gap-2">
                      {selected && <Check aria-hidden="true" className="size-5 shrink-0 text-primary" />}
                      {addon.name}
                    </span>
                    <span>{price == null ? "غير مسعّر" : formatPreviewAmount(price)}</span>
                  </Button>
                  {selected && (
                    <div role="group" aria-label={"تكرار " + addon.name}
                      className="flex items-center justify-end gap-2 p-1">
                      <span className="ms-auto text-xs text-muted-foreground">عدد الإضافة لكل وجبة (1–10)</span>
                      <Button type="button" variant="outline" className="size-12"
                        aria-label="قلّل عدد الإضافة" disabled={addonQuantity <= 1}
                        onClick={() => setAddons(current => current.map(item =>
                          item.id === addon.id ? { ...item, quantity: Math.max(1, (item.quantity ?? 1) - 1) } : item))}>
                        <Minus aria-hidden="true" />
                      </Button>
                      <output aria-live="polite" className="min-w-8 text-center tabular-nums">
                        {addonQuantity}
                      </output>
                      <Button type="button" variant="outline" className="size-12"
                        aria-label="زِد عدد الإضافة" disabled={addonQuantity >= 10}
                        onClick={() => setAddons(current => current.map(item =>
                          item.id === addon.id ? { ...item, quantity: Math.min(10, (item.quantity ?? 1) + 1) } : item))}>
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
        <div role="group" aria-label="كمية الصنف" className="flex items-center justify-between rounded-lg border px-3 py-2">
          <span className="font-semibold">الكمية</span>
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" className="size-12"
              aria-label="قلّل الكمية المختارة" disabled={quantity <= 1}
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}>
              <Minus aria-hidden="true" />
            </Button>
            <output aria-live="polite" className="min-w-8 text-center tabular-nums">{quantity}</output>
            <Button type="button" variant="outline" className="size-12"
              aria-label="زِد الكمية المختارة" disabled={quantity >= MAX_LINE_QUANTITY}
              onClick={() => setQuantity((current) => Math.min(MAX_LINE_QUANTITY, current + 1))}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            autoFocus
            className="min-h-14 w-full text-base font-bold"
            disabled={!variant || amount === null}
            onClick={() => {
              if (variant && amount !== null)
                onAdd({ product, variant, addons }, quantity);
            }}
          >
            {amount === null
              ? "أضف للسلة"
              : `${initial ? "حفظ التعديل" : "أضف للسلة"} · ${formatPreviewAmount(amount * quantity)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PosWorkspace({ catalog, operatorName = "موظف", navigation, operatorId, documentType }: {
  catalog: PublishedPosCatalog;
  operatorName?: string;
  navigation?: ReactNode;
  operatorId?: string | null;
  documentType?: string;
}) {
  const isTaxInvoice = documentType === "SIMPLIFIED_TAX_INVOICE";
  // Read business-only draft references once per signed-in operator. No
  // client-side total is ever considered an approved payable amount.
  const channels = useMemo(() => visibleSaleChannels(catalog), [catalog]);
  const [restored] = useState(() => readPosCartDraft(operatorId, catalog));
  const [channel, setChannel] = useState<Channel>(() => {
    const saved = restored?.channel ?? readLastPosChannel();
    return channels.some((entry) => entry.id === saved) ? saved : "restaurant";
  });
  const [pendingChannel, setPendingChannel] = useState<Channel | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>(restored?.lines ?? []);
  const [cartRevision, setCartRevision] = useState(restored?.revision ?? catalog.revision);
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const [externalOrderNumber, setExternalOrderNumber] = useState("");
  const [appPaymentStatus, setAppPaymentStatus] = useState<"paid" | "cash">("paid");
  const [quoteReview, setQuoteReview] = useState<{ key: string; data: PosQuote } | null>(null);
  const [quoteFailure, setQuoteFailure] = useState<{ key: string; message: string } | null>(null);
  const [, setQuoteLoading] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [lineDiscountInputs, setLineDiscountInputs] = useState<Record<string, PosDiscountInput>>({});
  const [invoiceDiscountInput, setInvoiceDiscountInput] = useState<PosDiscountInput>(null);
  const [financeReview, setFinanceReview] = useState<{ key: string; data: PosFinanceQuote } | null>(null);
  const [financeFailure, setFinanceFailure] = useState<{ key: string; message: string } | null>(null);
  const [financeLoading, setFinanceLoading] = useState(false);
  // autoPrint is read when the sale is issued, so a settings change applies
  // to the next sale without reloading the cashier.
  const [issuedInvoice, setIssuedInvoice] = useState<(PosInvoice & { autoPrint: boolean }) | null>(null);
  const [openDiscounts, setOpenDiscounts] = useState<Record<string, boolean>>({});
  const [invoiceDiscountOpen, setInvoiceDiscountOpen] = useState(false);
  const [staffPick, setStaffPick] = useState<StaffPick | null>(null);
  const [staffMealLineId, setStaffMealLineId] = useState<string | null>(null);
  const [staffPickerOpen, setStaffPickerOpen] = useState(false);
  const [flashProductId, setFlashProductId] = useState<string | null>(null);
  const [salesSeen, setSalesSeen] = useState(0);
  // Tell the cashier when a newer menu is published while this screen is
  // open (adjusting state during render: React's "previous props" pattern).
  const [seenRevision, setSeenRevision] = useState(catalog.revision);
  const [menuNotice, setMenuNotice] = useState<number | null>(null);
  if (catalog.revision !== seenRevision) {
    setSeenRevision(catalog.revision);
    if (catalog.revision > seenRevision) setMenuNotice(catalog.revision);
  }
  const recentInvoices = useRecentInvoices(salesSeen);
  const searchRef = useRef<HTMLInputElement>(null);
  const cartScrollRef = useRef<HTMLDivElement>(null);

  // "/" or F2 jumps to search from anywhere on the sale screen.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"
        || target.tagName === "SELECT" || target.isContentEditable);
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === "F2" || (event.key === "/" && !typing)) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keep the line the cashier just touched visible, even in a long order.
  useEffect(() => {
    if (!lastAddedId) return;
    const row = Array.from(cartScrollRef.current?.querySelectorAll<HTMLElement>("[data-line-id]") ?? [])
      .find((node) => node.dataset.lineId === lastAddedId);
    row?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [lastAddedId, cart]);

  useEffect(() => {
    setPosPaymentOpen(checkoutOpen);
    return () => setPosPaymentOpen(false);
  }, [checkoutOpen]);

  useEffect(() => {
    if (!flashProductId) return;
    const timer = window.setTimeout(() => setFlashProductId(null), 350);
    return () => window.clearTimeout(timer);
  }, [flashProductId]);

  useEffect(() => {
    writePosCartDraft(operatorId, { revision: cartRevision, channel, serviceMode: "restaurant", lines: cart });
  }, [operatorId, cartRevision, channel, cart]);

  useEffect(() => {
    if (!channels.some((entry) => entry.id === channel)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing reset of server-derived state; unmasked once the compiler stopped bailing on this component
      setChannel("restaurant");
      setPendingChannel(null);
    } else {
      rememberPosChannel(channel);
    }
  }, [channels, channel]);

  useEffect(() => {
    if (!undoState) return;
    const timer = window.setTimeout(() => setUndoState(null),
      Math.max(0, undoState.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [undoState]);

  const { categories, products } = catalog;
  const availableAddons = products
    .filter((item) => item.category === "addons")
    .map(({ id, name, variants }) => ({
      id,
      name,
      prices: variants[0].prices,
    }));
  const staleCart = cart.length > 0 && cartRevision !== catalog.revision;
  const itemCount = cart.reduce((count, line) => count + line.quantity, 0);
  const total = cartTotal(cart, channel);
  const incompatibleLines = pendingChannel
    ? cart.filter((line) => previewUnitPrice(line.variant, line.addons, pendingChannel) === null)
    : [];
  const quoteRequest = {
    revision: catalog.revision,
    channel,
    items: cart.map((line) => ({
      productId: line.product.id,
      variantId: line.variant.id,
      quantity: line.quantity,
      ...(line.addons.some(addon => (addon.quantity ?? 1) > 1)
        ? { addons: line.addons.map(addon => ({ productId: addon.id, quantity: addon.quantity ?? 1 })) }
        : { addonIds: line.addons.map(addon => addon.id) }),
    })),
  };
  const quoteKey = JSON.stringify(quoteRequest);
  const currentQuote = quoteReview?.key === quoteKey ? quoteReview.data : null;
  const currentQuoteError = quoteFailure?.key === quoteKey ? quoteFailure.message : null;
  const quoteValidationError = currentQuote ? validatePosCheckoutReview(quoteRequest, currentQuote) : null;
  const invoiceDiscount = toPosDiscount(invoiceDiscountInput);
  // Staff benefits exist on the restaurant channel only.
  const staff = channel === "restaurant" ? staffPick : null;
  const staffMealLine = staff && staffMealAvailable(staff)
    ? cart.find(line => line.id === staffMealLineId) : undefined;
  const financeItems = cart.flatMap((line) => {
    const item = {
      productId: line.product.id, variantId: line.variant.id, quantity: line.quantity,
      discount: toPosDiscount(lineDiscountInputs[line.id] ?? null),
      addons: line.addons.map(addon => ({
        productId: addon.id, quantity: addon.quantity ?? 1,
        discount: toPosDiscount(lineDiscountInputs[line.id + ":" + addon.id] ?? null),
      })),
    };
    // The free meal is one piece; the rest of the same line stays paid.
    return line === staffMealLine && line.quantity > 1
      ? [{ ...item, quantity: 1 }, { ...item, quantity: line.quantity - 1 }] : [item];
  });
  const invalidDiscount = invoiceDiscount === undefined || financeItems.some(line =>
    line.discount === undefined || line.addons.some(addon => addon.discount === undefined));
  const financeRequest: PosFinanceQuoteRequest = {
    revision: catalog.revision, channel,
    invoiceDiscount: invoiceDiscount ?? null,
    items: financeItems.map(line => ({
      ...line, discount: line.discount ?? null,
      addons: line.addons.map(addon => ({ ...addon, discount: addon.discount ?? null })),
    })),
    // Lines before the meal are never split, so its cart index is its item index.
    ...(staff ? { staff: { memberId: staff.id, discountPercent: staff.discountPercent,
      freeMealItemIndex: staffMealLine ? cart.indexOf(staffMealLine) : null } } : {}),
  };
  const financeKey = JSON.stringify(financeRequest);
  const currentFinanceQuote = financeReview?.key === financeKey ? financeReview.data : null;
  const currentFinanceError = financeFailure?.key === financeKey ? financeFailure.message : null;
  const financeValidationError = currentFinanceQuote
    ? validateFinancialQuote(financeRequest, currentFinanceQuote) : null;
  const verifiedFinanceQuote = !staleCart && !invalidDiscount && !financeValidationError
    ? currentFinanceQuote : null;
  // All pricing uses the backend's immutable published POS catalog. Discard
  // out-of-order responses on every cart/discount/channel/revision change.
  useEffect(() => {
    if (staleCart || invalidDiscount || !cart.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing reset of server-derived state; unmasked once the compiler stopped bailing on this component
      setFinanceReview(null);
      setFinanceFailure(null);
      setFinanceLoading(false);
      return;
    }
    const key = financeKey;
    let active = true;
    setFinanceLoading(true);
    const timer = window.setTimeout(() => {
      void fetchFinancialQuote(JSON.parse(key) as PosFinanceQuoteRequest)
        .then(data => {
          if (!active) return;
          setFinanceReview({ key, data });
          setFinanceFailure(null);
        }).catch(cause => {
          if (!active) return;
          const error = parseApiError(cause);
          setFinanceReview(null);
          setFinanceFailure({ key, message: financeQuoteErrorMessage(error, isTaxInvoice) });
        }).finally(() => { if (active) setFinanceLoading(false); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [financeKey, staleCart, invalidDiscount, cart.length, isTaxInvoice]);
  // App-channel price previews should update as soon as the cashier changes
  // the cart/channel. Requests are keyed to the exact snapshot: a late reply
  // cannot overwrite the current basket's price, and server money remains
  // authoritative in the separate financial quote above.
  useEffect(() => {
    if (channel === "restaurant" || staleCart || !cart.length || total === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing reset of server-derived state; unmasked once the compiler stopped bailing on this component
      setQuoteLoading(false);
      return;
    }
    const key = quoteKey;
    let active = true;
    setQuoteLoading(true);
    const timer = window.setTimeout(() => {
      void fetchPosQuote(JSON.parse(key) as typeof quoteRequest)
        .then(data => {
          if (!active) return;
          const error = validatePosCheckoutReview(JSON.parse(key) as typeof quoteRequest, data);
          if (error) {
            setQuoteReview(null);
            setQuoteFailure({ key, message: error });
            return;
          }
          setQuoteReview({ key, data });
          setQuoteFailure(null);
        })
        .catch(cause => {
          if (!active) return;
          const error = parseApiError(cause);
          setQuoteReview(null);
          setQuoteFailure({ key, message: error.code === "POS_CATALOG_CONFLICT"
            ? "تم نشر منيو أحدث. حدّث الصفحة وراجع الأسعار قبل البيع."
            : error.message || (isTaxInvoice ? "تعذر تسعير التطبيق من السيرفر." : "تعذر تسعير التطبيق من سيرفر Staging.") });
        })
        .finally(() => { if (active) setQuoteLoading(false); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [channel, quoteKey, staleCart, cart.length, total, isTaxInvoice]);
  // An earlier open dialog may not silently reappear after a re-quote.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing reset of server-derived state; unmasked once the compiler stopped bailing on this component
    if (!verifiedFinanceQuote) setCheckoutOpen(false);
  }, [verifiedFinanceQuote]);

  const revisedLines = staleCart
    ? cart.map((line) => {
        const revisedProduct = products.find((item) => item.id === line.product.id);
        const revisedVariant = revisedProduct?.variants.find((item) => item.id === line.variant.id);
        const revisedAddons = line.addons.map((addon) => {
          const updated = products.find((item) => item.id === addon.id && item.category === "addons");
          return updated && updated.active !== false && updated.variants.length === 1
            ? { id: updated.id, name: updated.name, prices: updated.variants[0].prices,
                quantity: addon.quantity ?? 1 }
            : null;
        });
        const valid = Boolean(
          revisedProduct && revisedProduct.active !== false && revisedVariant && revisedVariant.prices[channel] != null
          && (revisedProduct.category !== "addons" || revisedProduct.sellStandalone === true)
          && revisedAddons.every((addon) => addon && addon.prices[channel] != null
            && (revisedProduct?.allowedAddonIds === undefined || revisedProduct.allowedAddonIds.includes(addon.id)))
          && (!line.addons.length || revisedProduct?.hasAddons)
        );
        const nextSelection: Selection | null = valid && revisedProduct && revisedVariant
          ? { product: revisedProduct, variant: revisedVariant, addons: revisedAddons as Addon[] }
          : null;
        const oldUnit = previewUnitPrice(line.variant, line.addons, channel);
        const newUnit = nextSelection
          ? previewUnitPrice(nextSelection.variant, nextSelection.addons, channel)
          : null;
        return { line, oldUnit, newUnit, nextSelection };
      })
    : [];
  const canAcceptReprice = staleCart
    && channels.some((item) => item.id === channel)
    && revisedLines.every(({ nextSelection }) => nextSelection !== null);
  const revisedTotal = canAcceptReprice
    ? revisedLines.reduce((sum, { line, newUnit }) => sum + (newUnit ?? 0) * line.quantity, 0)
    : null;
  function acceptReprice() {
    if (!canAcceptReprice) return;
    setUndoState(null);
    setCart(revisedLines.map(({ line, nextSelection }) => ({
      ...line,
      ...nextSelection!,
    })));
    setCartRevision(catalog.revision);
    setProduct(null);
    setPendingChannel(null);
    setQuoteReview(null);
    setQuoteFailure(null);
  }

  const searchTerm = search.trim();
  const normalizedSearch = normalizeArabic(searchTerm);
  const visibleProducts = products.filter((item) =>
    item.active !== false && (item.category !== "addons" || item.sellStandalone === true)
    && item.variants.some((variant) => variant.prices[channel] != null)
  ).filter((item) =>
    searchTerm
      ? normalizeArabic(item.name).includes(normalizedSearch)
      : category === null || item.category === category
  );

  function commitChannelChange(next: Channel, remaining: CartLine[]) {
    setUndoState({
      kind: "channel", previous: cart, revision: cartRevision, channel,
      expiresAt: undoDeadline(),
    });
    setCart(remaining);
    setChannel(next);
    setPendingChannel(null);
    setLastAddedId(null);
    setCartNotice(null);
    setQuoteReview(null);
    setQuoteFailure(null);
    setFinanceReview(null);
    setFinanceFailure(null);
  }

  function chooseChannel(next: Channel) {
    if (next === channel || staleCart || !channels.some((entry) => entry.id === next)) return;
    if (!cart.length) {
      setChannel(next);
      setUndoState(null);
      setCartNotice(null);
    } else if (cart.some((line) => previewUnitPrice(line.variant, line.addons, next) === null)) {
      setPendingChannel(next);
    } else {
      commitChannelChange(next, cart);
    }
  }

  function applySelection(selection: Selection, quantity = 1, editId: string | null = null) {
    if (staleCart || !Number.isSafeInteger(quantity)
      || quantity < 1 || quantity > MAX_LINE_QUANTITY) return;
    const id = cartLineId(selection);
    const originalIndex = editId ? cart.findIndex((line) => line.id === editId) : -1;
    if (editId && originalIndex < 0) return;
    const others = editId ? cart.filter((line) => line.id !== editId) : [...cart];
    const matching = others.find((line) => line.id === id);
    if (matching && matching.quantity + quantity > MAX_LINE_QUANTITY) {
      setCartNotice("الحد الأقصى 99 وحدة لكل صنف بالحجم والإضافات نفسها.");
      return;
    }
    if (!matching && others.length >= MAX_CART_LINES) {
      setCartNotice("الحد الأقصى 50 سطرًا في السلة. راجع الأصناف الحالية.");
      return;
    }
    const next = matching
      ? others.map((line) => line.id === id ? { ...line, quantity: line.quantity + quantity } : line)
      : [...others];
    if (!matching) {
      next.splice(originalIndex < 0 ? next.length : Math.min(originalIndex, next.length),
        0, { ...selection, id, quantity });
    }
    setCart(next);
    setLastAddedId(id);
    setFlashProductId(selection.product.id);
    if (!cart.length) setCartRevision(catalog.revision);
    setCartNotice(null);
    setUndoState(null);
    setQuoteReview(null);
    setQuoteFailure(null);
    setProduct(null);
    setEditingLineId(null);
  }

  function chooseProduct(item: Product) {
    const variant = defaultVariant(item, channel);
    if (item.variants.length === 1 && !item.hasAddons && variant) {
      applySelection({ product: item, variant, addons: [] });
    } else {
      setEditingLineId(null);
      setProduct(item);
    }
  }

  function removeWithUndo(next: CartLine[]) {
    if (next.length === cart.length) return;
    setUndoState({
      previous: cart,
      revision: cartRevision,
      channel,
      expiresAt: undoDeadline(),
    });
    setCart(next);
    setLastAddedId(null);
    setQuoteReview(null);
    setQuoteFailure(null);
    setCartNotice(null);
  }

  function changeQuantity(id: string, delta: number) {
    if (staleCart) return;
    const line = cart.find((item) => item.id === id);
    if (!line) return;
    if (line.quantity + delta <= 0) {
      removeWithUndo(cart.filter((item) => item.id !== id));
      return;
    }
    if (line.quantity + delta > MAX_LINE_QUANTITY) {
      setCartNotice("الحد الأقصى 99 وحدة لكل صنف.");
      return;
    }
    setCart(cart.map((item) => item.id === id
      ? { ...item, quantity: item.quantity + delta } : item));
    setUndoState(null);
    setCartNotice(null);
    setQuoteReview(null);
    setQuoteFailure(null);
  }

  function undoRemoval() {
    if (!undoState || Date.now() > undoState.expiresAt
      || undoState.revision !== cartRevision
      || (undoState.kind !== "channel" && undoState.channel !== channel)) return;
    if (undoState.kind === "channel") setChannel(undoState.channel);
    setCart(undoState.previous);
    setLastAddedId(null);
    setUndoState(null);
    setQuoteReview(null);
    setQuoteFailure(null);
    setFinanceReview(null);
    setFinanceFailure(null);
  }

  const channelLabel = channels.find((item) => item.id === channel)?.label ?? channel;
  const bestSellers = computeBestSellers(recentInvoices, products, channel);
  const restaurantChannel = channel === "restaurant";
  const quantityInCart = new Map<string, number>();
  for (const line of cart) {
    quantityInCart.set(line.product.id, (quantityInCart.get(line.product.id) ?? 0) + line.quantity);
  }
  const serverTotals = verifiedFinanceQuote?.totals ?? null;
  const confirmingPrice = cart.length > 0 && !staleCart && !invalidDiscount
    && !currentFinanceError && !financeValidationError
    && (!verifiedFinanceQuote || financeLoading);
  const canPay = Boolean(verifiedFinanceQuote) && !financeLoading && !invalidDiscount && !staleCart;
  // Only the server-confirmed amount is ever shown as الإجمالي.
  const shownTotal = serverTotals ? serverTotals.grossHalalas : null;

  function pickStaff(member: StaffPick) {
    // The member's discount replaces anything typed by hand.
    setLineDiscountInputs({});
    setInvoiceDiscountInput(null);
    setInvoiceDiscountOpen(false);
    setOpenDiscounts({});
    setStaffPick(member);
    setStaffMealLineId(null);
    setStaffPickerOpen(false);
  }
  function clearStaff() {
    setStaffPick(null);
    setStaffMealLineId(null);
  }

  function openCheckout() {
    if (!canPay) return;
    setCheckoutOpen(true);
  }

  return (
    <div
      data-testid="pos-sale-viewport"
      dir="rtl"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-muted/30"
    >
      <header aria-label="شريط البيع"
        className="flex h-16 max-h-16 min-h-16 shrink-0 items-center gap-2 overflow-hidden border-b bg-card px-2 sm:px-3">
        <SidebarTrigger aria-label="فتح القائمة الجانبية" className="size-12 shrink-0" />
        <img src="/logo.png" alt="بيسك دايت" className="hidden size-10 shrink-0 object-contain sm:block" />
        <div className="relative min-w-24 flex-1">
          <Search aria-hidden="true"
            className="pointer-events-none absolute start-3 top-3.5 size-5 text-muted-foreground" />
          <Input ref={searchRef} type="search" aria-label="ابحث عن صنف" placeholder="ابحث عن صنف…"
            className="h-12 w-full ps-10 pe-12 text-base"
            value={search}
            onKeyDown={(event) => {
              if (event.key === "Enter" && visibleProducts.length === 1 && !staleCart) {
                event.preventDefault();
                chooseProduct(visibleProducts[0]);
                setSearch("");
              } else if (event.key === "Escape" && search) {
                event.preventDefault();
                setSearch("");
              }
            }}
            onChange={(event) => {
              setSearch(event.target.value);
              if (event.target.value) setCategory(null);
            }}
          />
          {search ? (
            <Button type="button" variant="ghost" size="icon"
              aria-label="امسح البحث" title="امسح البحث (Esc)"
              className="absolute end-1 top-1 size-10"
              onClick={() => { setSearch(""); searchRef.current?.focus(); }}>
              <X aria-hidden="true" />
            </Button>
          ) : (
            <kbd aria-hidden="true"
              className="pointer-events-none absolute end-3 top-3 hidden rounded border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground lg:block">
              /
            </kbd>
          )}
        </div>
        <span className="hidden max-w-32 shrink-0 truncate text-sm text-muted-foreground xl:inline"
          title={operatorName}>{operatorName}</span>
        {navigation}
      </header>
      {staleCart && (
        <section role="status" aria-label="مراجعة اختلاف أسعار المنيو"
          className="m-2 grid shrink-0 gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <div>
            <h2 className="font-bold">المنيو اتحدّث — راجع أسعار الطلب الحالي</h2>
            <p className="mt-1 opacity-80">الطلب اتعمل على نسخة {cartRevision} والمنيو دلوقتي نسخة {catalog.revision}. أكّد الأسعار الجديدة عشان تكمّل.</p>
          </div>
          <div className="max-h-48 space-y-2 overflow-auto">
            {revisedLines.map(({ line, oldUnit, newUnit }) => (
              <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-2 last:border-0">
                <span className="font-semibold">{line.product.name} · {line.variant.label} × {line.quantity}</span>
                <span className="text-xs tabular-nums">
                  القديم: {oldUnit == null ? "غير متاح" : formatPreviewAmount(oldUnit * line.quantity)}
                  {" — "}الجديد: {newUnit == null ? "لم يعد متاحًا" : formatPreviewAmount(newUnit * line.quantity)}
                </span>
                {newUnit === null && (
                  <Button size="sm" variant="outline" onClick={() => removeWithUndo(cart.filter((item) => item.id !== line.id))}>
                    احذف الصنف غير المتاح
                  </Button>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-between gap-3 font-semibold tabular-nums">
            <span>الإجمالي القديم: {total == null ? "غير متاح" : formatPreviewAmount(total)}</span>
            <span>الجديد: {revisedTotal === null ? "فيه أصناف غير متاحة" : formatPreviewAmount(revisedTotal)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!canAcceptReprice} onClick={acceptReprice} className="min-h-12">
              تأكيد الأسعار الجديدة
            </Button>
            <Button type="button" variant="outline" className="min-h-12"
              onClick={() => { setProduct(null); setPendingChannel(null); removeWithUndo([]); }}>
              إلغاء الطلب
            </Button>
          </div>
        </section>
      )}
      {menuNotice !== null && !staleCart && (
        <div role="status" aria-live="polite"
          className="flex shrink-0 items-center gap-3 border-b border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
          <BellRing aria-hidden="true" className="size-5 shrink-0" />
          <p className="flex-1">
            <b>تم نشر منيو جديد (نسخة {menuNotice}).</b> الأصناف والأسعار اللي قدامك اتحدثت.
            {cart.length > 0 && " أسعار السلة الحالية اتأكدت على النسخة الجديدة."}
          </p>
          <Button type="button" variant="outline" className="min-h-11 shrink-0"
            onClick={() => setMenuNotice(null)}>
            تمام
          </Button>
        </div>
      )}
      {bestSellers.length > 0 && !searchTerm && (
        <div role="group" aria-label="الأكثر مبيعًا"
          className="flex min-w-0 shrink-0 items-center gap-2 overflow-x-auto border-b bg-card px-2 py-1.5">
          <span className="shrink-0 px-1 text-sm font-bold text-primary">الأكثر مبيعًا</span>
          {bestSellers.map(({ product: item, variant }) => {
            const price = variant.prices[channel];
            return (
              <Button key={item.id + ":" + variant.id} type="button" variant="outline"
                className="min-h-12 shrink-0 gap-2 rounded-full border-primary/40 bg-card px-4 font-semibold"
                disabled={staleCart || price == null}
                title="إضافة مباشرة بدون إضافات"
                onClick={() => applySelection({ product: item, variant, addons: [] })}>
                {item.name}{item.variants.length > 1 ? " · " + variant.label : ""}
                {price != null && (
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">{formatPreviewAmount(price)}</span>
                )}
              </Button>
            );
          })}
        </div>
      )}
      <div className="grid min-h-0 flex-1 gap-2 overflow-hidden p-2 md:grid-cols-[minmax(0,1fr)_minmax(22.5rem,25rem)]">
        <section
          aria-label={isTaxInvoice ? "كتالوج نقطة البيع" : "الكتالوج التجريبي"}
          className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card"
        >
          <div
            role="group"
            aria-label="تصفية التصنيفات"
            className="flex min-w-0 shrink-0 gap-2 overflow-x-auto border-b p-2"
          >
            <Button
              type="button"
              variant={category === null && !searchTerm ? "default" : "outline"}
              aria-pressed={category === null}
              className="min-h-12 shrink-0 px-4 text-base"
              onClick={() => {
                setCategory(null);
                setSearch("");
              }}
            >
              كل الأصناف
            </Button>
            {categories.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant={category === item.id ? "default" : "outline"}
                aria-pressed={category === item.id}
                className="min-h-12 shrink-0 px-4 text-base"
                onClick={() => {
                  setCategory(item.id);
                  setSearch("");
                }}
              >
                {item.label}
              </Button>
            ))}
            <span role="status" className="sr-only">
              {visibleProducts.length} صنف
            </span>
          </div>
          <h2 className="sr-only">
            {searchTerm ? "نتائج البحث" :
              (categories.find((item) => item.id === category)?.label ?? "الأصناف")}
          </h2>
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain p-2">
            {searchTerm && visibleProducts.length > 0 && (
              <p className="mb-2 text-sm text-muted-foreground">
                {visibleProducts.length === 1
                  ? "اضغط Enter لإضافة الصنف"
                  : `${visibleProducts.length} نتيجة لـ «${searchTerm}»`}
              </p>
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
              {visibleProducts.map((item) => {
                const pricedVariants = item.variants
                  .map((variant) => variant.prices[channel])
                  .filter((value): value is number => typeof value === "number");
                const startingPrice = pricedVariants.length
                  ? Math.min(...pricedVariants)
                  : null;
                const inCart = quantityInCart.get(item.id) ?? 0;
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="outline"
                    data-flash={flashProductId === item.id ? "true" : undefined}
                    className={"relative h-auto min-h-[5.5rem] min-w-0 flex-col gap-1 overflow-hidden rounded-xl px-2 py-3 text-center whitespace-normal transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] "
                      + (inCart > 0 ? "border-primary/60 bg-primary/5 " : "")
                      + (flashProductId === item.id ? "border-primary bg-primary/15" : "")}
                    disabled={staleCart || startingPrice === null}
                    onClick={() => chooseProduct(item)}
                  >
                    {inCart > 0 && (
                      <span aria-label={`في الطلب ${inCart}`}
                        className="absolute top-1.5 start-1.5 flex min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
                        {inCart}
                      </span>
                    )}
                    <span className="text-base leading-snug font-semibold">{item.name}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {startingPrice === null
                        ? "غير مسعّر"
                        : item.variants.length > 1
                          ? `من ${formatPreviewAmount(startingPrice)}`
                          : formatPreviewAmount(startingPrice)}
                    </span>
                  </Button>
                );
              })}
            </div>
            {visibleProducts.length === 0 && (
              <div role="status" className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm text-muted-foreground">لا يوجد صنف بالاسم ده.</p>
                {searchTerm && (
                  <Button type="button" variant="outline" className="min-h-12"
                    onClick={() => { setSearch(""); searchRef.current?.focus(); }}>
                    امسح البحث
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>

        <aside
          id="pos-cart"
          aria-label={isTaxInvoice ? "سلة نقطة البيع" : "السلة التجريبية"}
          className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-card"
        >
          <div role="group" aria-label="قناة البيع" data-testid="pos-channel-strip"
            className="flex min-w-0 shrink-0 gap-1 overflow-x-auto border-b bg-muted/40 p-2">
            {channels.length === 1 ? (
              <span className="flex min-h-12 flex-1 items-center justify-center rounded-lg bg-primary px-4 font-bold text-primary-foreground"
                aria-label="القناة الوحيدة: المطعم">المطعم</span>
            ) : channels.map((option) => (
              <Button key={option.id} type="button"
                variant={channel === option.id ? "default" : "ghost"}
                aria-pressed={channel === option.id}
                disabled={staleCart}
                style={channel === option.id ? channelAccentStyle(option.id) : undefined}
                className={"min-h-12 min-w-20 flex-1 shrink-0 px-3 text-sm " +
                  (channel === option.id ? "font-bold shadow-sm" : "text-muted-foreground")}
                onClick={() => chooseChannel(option.id)}
              >
                {option.label}
              </Button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-2 px-3 pt-3 pb-1">
            <h2 className="text-base font-bold">سلة {channelLabel}</h2>
            <span
              className="rounded-full bg-muted px-2 text-sm tabular-nums"
              aria-label="عدد الأصناف"
            >
              {itemCount}
            </span>
            <div className="ms-auto flex items-center gap-1">
              {restaurantChannel && !staff && !staleCart && (
                <Button type="button" variant="outline" className="min-h-11 gap-2"
                  onClick={() => setStaffPickerOpen(true)}>
                  <UserRound aria-hidden="true" className="size-4" /> موظف
                </Button>
              )}
              {cart.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 text-muted-foreground"
                  onClick={() => { removeWithUndo([]); clearStaff(); }}
                >
                  مسح السلة
                </Button>
              )}
            </div>
          </div>
          {staff && (
            <div role="status" aria-label="بيع لموظف"
              className="mx-3 mb-1 flex shrink-0 items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-1 ps-3 pe-1">
              <UserRound aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{staff.name} · خصم {staff.discountPercent}%</p>
                <p className="text-xs">
                  {staffMealLine ? `وجبته المجانية: ${staffMealLine.product.name}`
                    : staffMealStatus(staff) + (staffMealAvailable(staff) && cart.length > 0
                      ? " — دوس «وجبته المجانية» على الصنف" : "")}
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0"
                aria-label="إلغاء بيع الموظف" title="رجّعه بيع عادي" onClick={clearStaff}>
                <X aria-hidden="true" />
              </Button>
            </div>
          )}
          <div ref={cartScrollRef} className="min-h-0 flex-1 overflow-auto overscroll-contain px-3">
            {undoState && !staleCart && (
              <div role="status" className="my-2 flex items-center justify-between gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
                <span>{undoState.kind === "channel"
                  ? `تم تحويل السلة إلى ${channelLabel}.`
                  : "اتحذف من الطلب."}</span>
                <Button type="button" variant="outline"
                  aria-label={undoState.kind === "channel" ? "تراجع عن تحويل القناة" : "تراجع عن الحذف"}
                  className="min-h-11 shrink-0" onClick={undoRemoval}>
                  <Undo2 aria-hidden="true" /> تراجع
                </Button>
              </div>
            )}
            {cartNotice && <p role="alert" className="my-2 text-sm text-destructive">{cartNotice}</p>}
            {!restaurantChannel && (
              <div className="my-2 grid gap-2 rounded-xl border p-3" style={{ borderColor: channelAccentStyle(channel)?.borderColor as string | undefined }}>
                <label className="grid gap-1 text-sm font-medium">
                  رقم طلب {channelLabel} (اختياري)
                  <Input aria-label="الرقم الخارجي لطلب التطبيق" value={externalOrderNumber}
                    maxLength={60} placeholder="مثال: 48213" dir="ltr" inputMode="numeric"
                    className="h-12 text-right" onChange={(event) => setExternalOrderNumber(event.target.value)} />
                </label>
                <div role="group" aria-label="حالة دفع طلب التطبيق" className="grid grid-cols-2 gap-2">
                  {([["paid", "مدفوع"], ["cash", "كاش"]] as const).map(([id, label]) => (
                    <Button key={id} type="button"
                      variant={appPaymentStatus === id ? "secondary" : "outline"}
                      aria-pressed={appPaymentStatus === id}
                      className={"min-h-12 gap-2 border-2 " + (
                        appPaymentStatus === id
                          ? "border-primary bg-primary/10 font-bold text-foreground"
                          : "border-border"
                      )}
                      onClick={() => setAppPaymentStatus(id)}>
                      {appPaymentStatus === id && <Check aria-hidden="true" className="size-5 text-primary" />}
                      {label}
                    </Button>
                  ))}
                </div>
                <p role="status" className="sr-only">
                  الحالة المختارة: {appPaymentStatus === "paid" ? "مدفوع" : "كاش"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isTaxInvoice ? "يُسجَّل طلب التطبيق كمستحق على القناة، وكاش التطبيقات لا يُضاف لدرج المطعم." : "يُسجَّل البيع التجريبي كمستحق على التطبيق، وكاش التطبيقات لا يُضاف لدرج المطعم."}
                </p>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
                <ShoppingBasket aria-hidden="true" className="size-10 opacity-40" />
                <p className="text-sm">
                  {isTaxInvoice ? "اختر صنفًا لإضافته إلى السلة." : "اختر صنفًا لتجربة إضافته إلى السلة."}
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {cart.map((line) => {
                  const name = `${line.product.name} ${line.variant.label}`;
                  const price = previewUnitPrice(
                    line.variant,
                    line.addons,
                    channel
                  );
                  const discountKeys = [line.id, ...line.addons.map((addon) => line.id + ":" + addon.id)];
                  const lineHasDiscount = discountKeys.some((key) => lineDiscountInputs[key] != null);
                  const discountOpen = openDiscounts[line.id] ?? false;
                  return (
                    <li key={line.id}
                      data-line-id={line.id}
                      className={"grid gap-1.5 rounded-lg px-1 py-2.5 transition-colors duration-300 " + (lastAddedId === line.id ? "bg-primary/10" : "")}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold leading-snug">
                            {line.product.name}
                            <span className="ms-1 text-sm font-normal text-muted-foreground">· {line.variant.label}</span>
                          </p>
                          {line.addons.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                              + {line.addons.map((addon) => ((addon.quantity ?? 1) > 1 ? (addon.quantity ?? 1) + "× " : "") + addon.name).join("، ")}
                            </p>
                          )}
                          {lineHasDiscount && !discountOpen && (
                            <p className="mt-0.5 inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 text-xs font-medium text-primary">
                              <Tag aria-hidden="true" className="size-3" /> عليه خصم
                            </p>
                          )}
                          {staff && staffMealAvailable(staff) && !staleCart && (
                            <Button type="button" variant={line === staffMealLine ? "secondary" : "outline"}
                              className={"mt-1 min-h-11 gap-2 text-xs " + (line === staffMealLine
                                ? "border-primary bg-primary/10 font-bold text-foreground" : "")}
                              aria-pressed={line === staffMealLine} aria-label={`وجبته المجانية: ${name}`}
                              onClick={() => setStaffMealLineId(line === staffMealLine ? null : line.id)}>
                              {line === staffMealLine
                                ? <Check aria-hidden="true" className="size-4 text-primary" />
                                : <Utensils aria-hidden="true" className="size-4" />}
                              وجبته المجانية{line === staffMealLine && line.quantity > 1 ? " (واحدة بس)" : ""}
                            </Button>
                          )}
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {price === null
                            ? "غير مسعّر"
                            : formatPreviewAmount(price * line.quantity)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <div className="flex items-center rounded-lg border">
                          <Button
                            type="button"
                            variant="ghost"
                            className="size-11 rounded-e-none"
                            aria-label={`زِد كمية ${name}`}
                            disabled={staleCart || line.quantity >= MAX_LINE_QUANTITY}
                            onClick={() => changeQuantity(line.id, 1)}
                          >
                            <Plus />
                          </Button>
                          <span className="min-w-8 text-center font-bold tabular-nums">
                            {line.quantity}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            className="size-11 rounded-s-none"
                            aria-label={`قلّل كمية ${name}`}
                            disabled={staleCart}
                            onClick={() => changeQuantity(line.id, -1)}
                          >
                            {line.quantity === 1 ? <Trash2 className="text-destructive" /> : <Minus />}
                          </Button>
                        </div>
                        <div className="ms-auto flex items-center gap-1">
                          {(
                            <Button type="button" variant="ghost" size="icon" className="size-11"
                              aria-label={`تعديل ${name}`} title="تعديل الحجم والإضافات" disabled={staleCart}
                              onClick={() => {
                                setEditingLineId(line.id);
                                setProduct(line.product);
                              }}>
                              <Pencil aria-hidden="true" className="size-4" />
                            </Button>
                          )}
                          {!staleCart && !staff && (
                            <Button type="button" size="icon"
                              variant={discountOpen || lineHasDiscount ? "secondary" : "ghost"}
                              className="size-11"
                              aria-label={`خصم على ${name}`} title="خصم على الصنف"
                              aria-expanded={discountOpen}
                              onClick={() => setOpenDiscounts((current) => ({ ...current, [line.id]: !discountOpen }))}>
                              <Tag aria-hidden="true" className="size-4" />
                            </Button>
                          )}
                          <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-destructive"
                            aria-label={`احذف ${name}`} title="احذف من الطلب" disabled={staleCart}
                            onClick={() => removeWithUndo(cart.filter((item) => item.id !== line.id))}>
                            <Trash2 aria-hidden="true" className="size-4" />
                          </Button>
                        </div>
                      </div>
                      {!staleCart && !staff && discountOpen && (
                        <div className="grid gap-1">
                          <PosDiscountEditor label={"خصم الصنف " + name}
                            value={lineDiscountInputs[line.id] ?? null}
                            onChange={value => setLineDiscountInputs(current => ({
                              ...current, [line.id]: value,
                            }))} />
                          {line.addons.map(addon => (
                            <PosDiscountEditor key={addon.id}
                              label={"خصم إضافة " + addon.name}
                              value={lineDiscountInputs[line.id + ":" + addon.id] ?? null}
                              onChange={value => setLineDiscountInputs(current => ({
                                ...current, [line.id + ":" + addon.id]: value,
                              }))} />
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {!staleCart && !staff && cart.length > 0 && (
              invoiceDiscountOpen || invoiceDiscountInput !== null ? (
                <div className="my-2">
                  <PosDiscountEditor label="خصم الفاتورة" value={invoiceDiscountInput}
                    onChange={setInvoiceDiscountInput} />
                </div>
              ) : (
                <Button type="button" variant="ghost" className="my-1 min-h-11 gap-2 text-muted-foreground"
                  onClick={() => setInvoiceDiscountOpen(true)}>
                  <Tag aria-hidden="true" className="size-4" /> خصم على الفاتورة كلها
                </Button>
              )
            )}
            {invalidDiscount && <p role="alert" className="text-xs text-destructive">
              صحّح قيمة الخصم عشان تقدر تدفع.
            </p>}
            {currentFinanceError && <p role="alert" className="my-1 text-xs text-destructive">
              {currentFinanceError}
            </p>}
            {financeValidationError && <p role="alert" className="my-1 text-xs text-destructive">
              {financeValidationError}
            </p>}
            {(currentQuoteError || quoteValidationError) && (
              <p role="alert" className="my-1 text-xs text-destructive">
                {currentQuoteError || quoteValidationError}
              </p>
            )}
          </div>
          <section aria-label={verifiedFinanceQuote ? "تسعير الفاتورة النهائي" : undefined}
            className="grid shrink-0 gap-2 border-t bg-card p-3">
            {verifiedFinanceQuote && (
              <h3 className="sr-only">
                {isTaxInvoice ? "تسعير السيرفر" : "تسعير سيرفر Staging"} · المنيو {verifiedFinanceQuote.revision}
              </h3>
            )}
            {serverTotals && serverTotals.totalDiscountHalalas > 0 && (
              <div className="flex justify-between gap-2 text-sm tabular-nums">
                <span>قبل الخصم</span>
                <span>{formatPreviewAmount(serverTotals.beforeDiscountHalalas)}</span>
              </div>
            )}
            {serverTotals && serverTotals.totalDiscountHalalas > 0 && (
              <div className="flex justify-between gap-2 text-sm font-medium text-primary tabular-nums">
                <span>الخصم</span><span>− {formatPreviewAmount(serverTotals.totalDiscountHalalas)}</span>
              </div>
            )}
            <div className="flex items-end justify-between gap-2" aria-live="polite">
              <div>
                <span className="text-base font-bold">الإجمالي</span>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {confirmingPrice
                    ? <span className="inline-flex items-center gap-1"><Loader2 aria-hidden="true" className="size-3 animate-spin" /> جاري تأكيد السعر…</span>
                    : serverTotals
                      ? `شامل ضريبة ${formatPreviewAmount(serverTotals.vatHalalas)}`
                      : "شامل الضريبة"}
                </p>
              </div>
              <strong data-testid="pos-total"
                className="text-[2rem] leading-none font-extrabold tabular-nums">
                {shownTotal === null ? "—" : formatPreviewAmount(shownTotal)}
              </strong>
            </div>
            {restaurantChannel ? (
              <Button type="button" className="h-16 w-full gap-2 text-lg font-bold"
                disabled={!canPay} onClick={openCheckout}>
                <Banknote aria-hidden="true" className="size-6" /> تحصيل المبلغ
              </Button>
            ) : (
              <Button type="button" className="h-16 w-full gap-2 text-lg font-bold"
                style={canPay ? channelAccentStyle(channel) : undefined}
                disabled={!canPay} onClick={openCheckout}>
                <Smartphone aria-hidden="true" className="size-6" /> سجّل طلب {channelLabel}
              </Button>
            )}
          </section>
        </aside>
      </div>
      {checkoutOpen && verifiedFinanceQuote && (
        <PosFinancialCheckout
          quote={verifiedFinanceQuote}
          request={financeRequest}
          channelName={channels.find(item => item.id === channel)?.label ?? channel}
          documentType={documentType}
          externalOrderNumber={externalOrderNumber}
          externalPaymentStatus={appPaymentStatus}
          operatorId={operatorId}
          onClose={() => setCheckoutOpen(false)}
          onSale={invoice => {
            setCheckoutOpen(false);
            setIssuedInvoice({ ...invoice, autoPrint: readAutoPrint() });
            rememberIssuedSale(invoice);
            setSalesSeen((count) => count + 1);
            setCart([]);
            setCartRevision(catalog.revision);
            setUndoState(null);
            setLastAddedId(null);
            setCartNotice(null);
            setLineDiscountInputs({});
            setInvoiceDiscountInput(null);
            setInvoiceDiscountOpen(false);
            setOpenDiscounts({});
            clearStaff();
            setQuoteReview(null);
            setQuoteFailure(null);
            setFinanceReview(null);
            setFinanceFailure(null);
            setExternalOrderNumber("");
            setAppPaymentStatus("paid");
          }}
        />
      )}
      {staffPickerOpen && <PosStaffPicker onClose={() => setStaffPickerOpen(false)} onPick={pickStaff} />}
      {issuedInvoice && <PosInvoiceReceipt invoice={issuedInvoice} channels={catalog.channels} justIssued
        autoPrint={issuedInvoice.autoPrint}
        onClose={() => { setIssuedInvoice(null); window.setTimeout(() => searchRef.current?.focus(), 0); }} />}
      {product && !staleCart && (
        <ProductOptions
          product={product}
          channel={channel}
          availableAddons={availableAddons.filter((addon) =>
            product.allowedAddonIds === undefined || product.allowedAddonIds.includes(addon.id)
          )}
          key={editingLineId ?? product.id}
          initial={cart.find((line) => line.id === editingLineId)}
          onClose={() => { setProduct(null); setEditingLineId(null); }}
          onAdd={(selection, quantity) => applySelection(selection, quantity, editingLineId)}
        />
      )}
      {pendingChannel && !staleCart && (
        <Dialog open onOpenChange={(open) => { if (!open) setPendingChannel(null); }}>
          <DialogContent dir="rtl" className="text-right">
            <DialogHeader>
              <DialogTitle>أصناف غير متاحة في القناة الجديدة</DialogTitle>
              <DialogDescription>
                الأصناف التالية غير مسعّرة في {channels.find((entry) => entry.id === pendingChannel)?.label ?? pendingChannel}.
                لن نحذف أي صنف إلا بعد تأكيدك.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-52 list-disc space-y-2 overflow-y-auto pe-5 text-sm">
              {incompatibleLines.map((line) => (
                <li key={line.id}>
                  {line.product.name} — {line.variant.label}
                  {line.addons.length ? ` (${line.addons.map((addon) => addon.name).join("، ")})` : ""}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-12"
                onClick={() => setPendingChannel(null)}>
                ارجع إلى {channels.find((entry) => entry.id === channel)?.label ?? channel}
              </Button>
              <Button type="button" className="min-h-12"
                onClick={() => {
                  if (!pendingChannel) return;
                  commitChannelChange(pendingChannel, cart.filter((line) =>
                    previewUnitPrice(line.variant, line.addons, pendingChannel) !== null));
                }}>
                احذف الأصناف غير المتاحة وكمّل
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
