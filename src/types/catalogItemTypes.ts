export interface CatalogNutrition {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
}

export interface CatalogItem {
  id: string;
  key: string;
  nameI18n: { ar: string; en: string };
  itemKind: string;
  nutrition: CatalogNutrition;
  isActive: boolean;
  isAvailable: boolean;
  autoCreated?: boolean;
  nutritionStatus?: "complete" | "incomplete";
  linkedProductsCount: number;
  linkedOptionsCount: number;
  usageCount: number;
}

export interface CatalogItemsResponse {
  status: boolean;
  data: CatalogItem[];
}

export const CATALOG_ITEM_KINDS = [
  "product",
  "protein",
  "carb",
  "salad_ingredient",
  "sandwich",
  "addon",
  "drink",
  "dessert",
  "other",
] as const;

export type CatalogItemKind = (typeof CATALOG_ITEM_KINDS)[number];

export const CATALOG_ITEM_KIND_LABELS: Record<CatalogItemKind, string> = {
  product: "منتج",
  protein: "بروتين",
  carb: "كربوهيدرات",
  salad_ingredient: "مكون سلطة",
  sandwich: "ساندويتش",
  addon: "إضافة",
  drink: "مشروب",
  dessert: "حلويات",
  other: "أخرى",
};

export interface CreateCatalogItemPayload {
  key?: string;
  nameI18n: { ar: string; en: string };
  itemKind: CatalogItemKind;
  nutrition: CatalogNutrition;
  /** Skip duplicate protection (the server still rejects an existing key). */
  allowDuplicate?: boolean;
}

export interface CatalogItemDuplicate extends CatalogItem {
  matchedBy: string[];
}
