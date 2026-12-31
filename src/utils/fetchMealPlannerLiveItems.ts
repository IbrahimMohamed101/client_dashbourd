import api from "@/lib/apis";

const LIVE_ITEMS_ROUTE = "/api/dashboard/meal-builder/live-items";

export type LiveItemType = "option" | "product";

export interface LiveItem {
  id: string;
  type: LiveItemType;
  key: string;
  name: { ar: string; en: string };
  imageUrl: string;
  isOpen: boolean;
  closedReasons: string[];
}

export interface LiveCard {
  key: string;
  title: { ar: string; en: string };
  role: "protein" | "carbs" | "product";
  canAdd: boolean;
  items: LiveItem[];
  addable: Array<{ id: string; key: string; name: { ar?: string; en?: string } }>;
}

export interface LiveItemsData {
  published: boolean;
  hasUnpublishedChanges: boolean;
  cards: LiveCard[];
}

export interface AddLiveItemPayload {
  sectionKey: string;
  optionId?: string;
  name?: { ar: string; en?: string };
  nutrition?: Partial<
    Record<"calories" | "proteinGrams" | "carbGrams" | "fatGrams", number>
  >;
}

export async function getLiveItems(): Promise<LiveItemsData> {
  const response = await api.get(LIVE_ITEMS_ROUTE);
  return response.data.data;
}

export async function setLiveItemOpen(params: {
  type: LiveItemType;
  id: string;
  isOpen: boolean;
}): Promise<LiveItem> {
  const response = await api.patch(
    `${LIVE_ITEMS_ROUTE}/${params.type}/${encodeURIComponent(params.id)}`,
    { isOpen: params.isOpen }
  );
  return response.data.data;
}

export async function addLiveItem(payload: AddLiveItemPayload): Promise<LiveItem> {
  const response = await api.post(LIVE_ITEMS_ROUTE, payload);
  return response.data.data;
}
