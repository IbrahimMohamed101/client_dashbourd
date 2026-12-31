import { ADDON_QUERY_KEYS } from "../../utils/addonPickerContract.ts";

export const MENU_PRODUCTS_QUERY_KEY = "menu.products";
export const MENU_CATEGORIES_QUERY_KEY = "menu.categories";

export const MEAL_PLANNER_LIVE_ITEMS_KEY = "dashboard.meal-planner.live-items";

// Every screen that shows what customers currently see in the subscription menu.
export const SUBSCRIPTION_MENU_INVALIDATION_KEYS = [
  [MEAL_PLANNER_LIVE_ITEMS_KEY],
  ["dashboard.meal-planner.v2.state"],
  ["dashboard.meal-planner.v2.readiness"],
  ["dashboard.meal-planner.v2.catalog"],
  ["dashboard.meal-planner.v2.picker"],
  ["subscriptions.meal-planner-menu"],
  ["menu.optionGroupOptions"],
];

export const ADDON_PICKER_INVALIDATION_KEYS = [
  ADDON_QUERY_KEYS.productPicker,
  ADDON_QUERY_KEYS.categoryPicker,
];

export const MENU_PRODUCT_INVALIDATION_KEYS = [
  [MENU_PRODUCTS_QUERY_KEY],
  ...ADDON_PICKER_INVALIDATION_KEYS,
  ...SUBSCRIPTION_MENU_INVALIDATION_KEYS,
];

export const MENU_PRODUCT_AND_CATEGORY_INVALIDATION_KEYS = [
  [MENU_PRODUCTS_QUERY_KEY],
  [MENU_CATEGORIES_QUERY_KEY],
  ...ADDON_PICKER_INVALIDATION_KEYS,
  ...SUBSCRIPTION_MENU_INVALIDATION_KEYS,
];

export const MENU_CATEGORY_INVALIDATION_KEYS = [
  [MENU_CATEGORIES_QUERY_KEY],
  ...ADDON_PICKER_INVALIDATION_KEYS,
];

export const MENU_CATEGORY_AND_PRODUCT_INVALIDATION_KEYS = [
  [MENU_CATEGORIES_QUERY_KEY],
  [MENU_PRODUCTS_QUERY_KEY],
  ...ADDON_PICKER_INVALIDATION_KEYS,
];
