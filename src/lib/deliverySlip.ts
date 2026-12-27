import { getDeliveryAddressPresentation } from "@/lib/deliveryAddress";
import { getDeliveryOperationWindow, getDeliveryOperationZone } from "@/lib/deliveryOperations";
import { getPendingSlipAddons, type DeliverySlipAddonChoices } from "@/lib/deliverySlipAddons";
import type { DeliverySlipMealChoice, DeliverySlipMealChoices } from "@/lib/deliverySlipMealChoices";
import { getOperationsDisplayReference } from "@/lib/operationsBoard";
import {
  buildKitchenV2Presentation,
  selectedMealDetails,
} from "@/lib/operationsKitchenV2Presentation";
import { buildOperationsOrderPresentation } from "@/lib/operationsOrderPresentation";
import { isOneTimeOrder, type UnifiedQueueItem } from "@/types/dashboardOpsTypes";

export interface DeliverySlipLine {
  name: string;
  quantity: number;
  details: string[];
}

/** What the operator named for one printed slip. */
export interface DeliverySlipChoices {
  meals?: DeliverySlipMealChoices;
  addons?: DeliverySlipAddonChoices;
}

export interface DeliverySlip {
  reference: string;
  orderNumber: string;
  sourceLabel: string;
  statusLabel: string;
  customerName: string;
  customerPhone: string;
  date: string;
  window: string;
  address: string;
  addressDetails: Array<{ label: string; value: string }>;
  addressNotes: string;
  /** Only set for real coordinates: a text search is not a reliable location. */
  locationUrl: string | null;
  meals: DeliverySlipLine[];
  addons: DeliverySlipLine[];
  /** Add-on subscriptions with no product for the day; not counted as items. */
  unnamedAddons: string[];
  itemCount: number;
  /** Shown in place of the items when they cannot be listed reliably. */
  itemsMessage: string | null;
  notes: string;
  allergies: string;
  payment: string;
}

const CATALOG_KEY = /^[a-z0-9]+([_:-][a-z0-9]+)*$/;
const COORDINATES_URL = /[?&]query=-?\d+(\.\d+)?,-?\d+(\.\d+)?$/;

/** Three identical chef-choice cards read better on paper as one line ×3. */
function mergeLines(lines: DeliverySlipLine[]): DeliverySlipLine[] {
  const merged = new Map<string, DeliverySlipLine>();
  for (const line of lines) {
    const key = JSON.stringify([line.name, line.details]);
    const existing = merged.get(key);
    if (existing) existing.quantity += line.quantity;
    else merged.set(key, { ...line });
  }
  return [...merged.values()];
}

function line2(item: UnifiedQueueItem): string {
  const address = item.delivery?.address;
  if (!address || typeof address !== "object") return "";
  const value = (address as Record<string, unknown>).line2;
  return typeof value === "string" ? value.trim() : "";
}

/** Meals the customer has not picked, so the operator may name them on paper. */
export function getChefChoiceCards(item: UnifiedQueueItem) {
  return buildKitchenV2Presentation(item).cards.filter((card) => card.type === "chef_choice");
}

function chosenMealName(title: string, choice: DeliverySlipMealChoice | undefined): string {
  if (!choice || (!choice.protein && !choice.carbs.length)) return title;
  return [choice.protein || title, ...choice.carbs].join(" + ");
}

export function buildDeliverySlip(
  item: UnifiedQueueItem,
  choices: DeliverySlipChoices = {}
): DeliverySlip {
  const kitchen = buildKitchenV2Presentation(item);
  const oneTime = isOneTimeOrder(item);
  const order = oneTime ? buildOperationsOrderPresentation(item) : null;
  const address = getDeliveryAddressPresentation(item);
  const zone = getDeliveryOperationZone(item);

  let meals: DeliverySlipLine[] = kitchen.cards.map((card) => ({
    name: card.type === "chef_choice" ? chosenMealName(card.title, choices.meals?.[card.key]) : card.title,
    quantity: card.quantity,
    details: [
      ...selectedMealDetails(card).filter((detail) => !detail.endsWith(`: ${card.title}`)),
      ...(card.notes ? [`ملاحظة: ${card.notes}`] : []),
    ],
  }));
  // Drinks and desserts of an order arrive as add-ons; do not list them twice.
  if (!meals.length && !kitchen.addonGroups.length && order) {
    meals = order.items.map((entry) => ({
      name: entry.name,
      quantity: entry.quantity,
      details: [
        ...entry.selectionGroups.map(
          (group) =>
            `${group.name}: ${group.options
              .map((option) => `${option.optionName}${option.quantity > 1 ? ` ×${option.quantity}` : ""}`)
              .join("، ")}`
        ),
        ...(entry.notes ? [`ملاحظة: ${entry.notes}`] : []),
      ],
    }));
  }
  meals = mergeLines(meals);

  const pendingAddons = getPendingSlipAddons(item).map(({ key, label }) => ({
    label,
    product: choices.addons?.[key] ?? "",
  }));
  const addons = mergeLines([
    ...kitchen.addonGroups.flatMap((group) =>
      group.items.map((addon) => ({
        name: addon.name,
        quantity: addon.quantity,
        // Extras outside a subscription carry a catalog key as their label.
        details: [
          [CATALOG_KEY.test(group.label) ? "" : group.label, addon.grams ? `${addon.grams} جم` : ""]
            .filter(Boolean)
            .join(" — "),
        ].filter(Boolean),
      }))
    ),
    ...pendingAddons
      .filter(({ product }) => product)
      .map(({ label, product }) => ({ name: product, quantity: 1, details: [label] })),
  ]);
  const unnamedAddons = [
    ...new Set(pendingAddons.filter(({ product }) => !product).map(({ label }) => label)),
  ];
  const itemCount = [...meals, ...addons].reduce((sum, line) => sum + line.quantity, 0);

  const addressDetails = address.details
    .map(({ label, value }) => ({ label, value }))
    .filter(({ value }) => value !== address.summary);
  const secondLine = line2(item);
  if (secondLine) addressDetails.push({ label: "تفاصيل إضافية", value: secondLine });
  if (zone && zone !== address.summary && !addressDetails.some(({ value }) => value === zone)) {
    addressDetails.unshift({ label: "المنطقة", value: zone });
  }

  return {
    reference: getOperationsDisplayReference(item),
    orderNumber: item.orderNumber && item.orderNumber !== item.reference ? item.orderNumber : "",
    sourceLabel: oneTime ? "طلب فردي" : "اشتراك يومي",
    statusLabel: item.statusLabel || item.status,
    customerName: item.customer?.name || "عميل غير معروف",
    customerPhone: item.customer?.phone || "",
    date: item.context.date || "",
    window: getDeliveryOperationWindow(item),
    address: address.summary,
    addressDetails,
    addressNotes: address.notes,
    locationUrl: address.mapUrl && COORDINATES_URL.test(address.mapUrl) ? address.mapUrl : null,
    meals,
    addons,
    unnamedAddons,
    itemCount,
    itemsMessage: itemCount
      ? null
      : kitchen.supported
        ? "لا توجد أصناف مسجلة لهذا اليوم."
        : (kitchen.unsupportedMessage ?? null),
    notes: item.fulfillment?.notes || item.context.notes || "",
    allergies: item.fulfillment?.allergies || "",
    payment: order ? [order.paymentLabel, order.totalLabel].filter(Boolean).join(" — ") : "",
  };
}
