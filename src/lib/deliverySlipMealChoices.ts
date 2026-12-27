import axios from "axios";
import { queryOptions } from "@tanstack/react-query";
import { resolveOperationsLocalizedText } from "@/lib/operationsKitchenV2Presentation";

/** What the operator typed in for one chef-choice meal. Paper only, never saved. */
export interface DeliverySlipMealChoice {
  protein: string;
  carbs: string[];
}

/** Keyed by the kitchen card key. */
export type DeliverySlipMealChoices = Record<string, DeliverySlipMealChoice>;

export interface DeliverySlipMealMenu {
  proteins: string[];
  carbs: string[];
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : {};
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const PROTEIN_GROUPS = new Set(["protein", "proteins"]);
const CARB_GROUPS = new Set(["carb", "carbs"]);

export function readDeliverySlipMealMenu(response: unknown): DeliverySlipMealMenu {
  const catalog = asRecord(asRecord(asRecord(response).data).builderCatalog);
  const proteins = new Set<string>();
  const carbs = new Set<string>();

  for (const section of asArray(catalog.sections)) {
    for (const product of asArray(asRecord(section).products)) {
      for (const rawGroup of asArray(asRecord(product).optionGroups)) {
        const group = asRecord(rawGroup);
        const keys = [group.key, group.sourceKey].map((key) => String(key ?? "").toLowerCase());
        const target = keys.some((key) => PROTEIN_GROUPS.has(key))
          ? proteins
          : keys.some((key) => CARB_GROUPS.has(key))
            ? carbs
            : null;
        if (!target) continue;
        for (const option of asArray(group.options)) {
          const name = resolveOperationsLocalizedText(asRecord(option), "").trim();
          if (name) target.add(name);
        }
      }
    }
  }
  return { proteins: [...proteins], carbs: [...carbs] };
}

export const deliverySlipMealMenuQueryOptions = queryOptions({
  queryKey: ["delivery-slip", "meal-menu"],
  // Public customer endpoint. It answers 401 to a dashboard token, which the
  // shared api client would treat as an expired session and log the user out,
  // so it is requested without one.
  queryFn: async ({ signal }) => {
    const response = await axios.get(
      `${import.meta.env?.VITE_BACKEND_URL || ""}/api/subscriptions/meal-planner-menu`,
      { params: { lang: "ar" }, signal }
    );
    return readDeliverySlipMealMenu(response.data);
  },
  staleTime: 5 * 60 * 1000,
  retry: 1,
});
