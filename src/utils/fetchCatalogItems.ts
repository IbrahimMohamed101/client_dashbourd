import api from "@/lib/apis";
import type {
  CatalogItem,
  CatalogItemDuplicate,
  CatalogItemsResponse,
  CatalogNutrition,
  CreateCatalogItemPayload,
} from "@/types/catalogItemTypes";

export async function fetchCatalogItems(
  search = ""
): Promise<CatalogItemsResponse> {
  const params = search.trim() ? { search: search.trim() } : undefined;
  const response = await api.get("/api/dashboard/catalog-items", { params });
  return response.data as CatalogItemsResponse;
}

export async function updateCatalogItemNutrition(
  id: string,
  nutrition: CatalogNutrition
): Promise<CatalogItem> {
  const response = await api.patch(`/api/dashboard/catalog-items/${id}`, {
    nutrition,
  });
  return response.data.data as CatalogItem;
}

export class CatalogItemDuplicateError extends Error {
  duplicates: CatalogItemDuplicate[];

  constructor(duplicates: CatalogItemDuplicate[]) {
    super("CATALOG_ITEM_DUPLICATE");
    this.name = "CatalogItemDuplicateError";
    this.duplicates = duplicates;
  }
}

export async function createCatalogItem(
  payload: CreateCatalogItemPayload
): Promise<CatalogItem> {
  try {
    const response = await api.post("/api/dashboard/catalog-items", payload);
    return response.data.data as CatalogItem;
  } catch (error) {
    const body = (
      error as {
        response?: {
          status?: number;
          data?: {
            error?: {
              code?: string;
              details?: { duplicates?: CatalogItemDuplicate[] };
            };
          };
        };
      }
    ).response;
    if (
      body?.status === 409 &&
      body.data?.error?.code === "CATALOG_ITEM_DUPLICATE"
    ) {
      throw new CatalogItemDuplicateError(
        body.data.error.details?.duplicates ?? []
      );
    }
    throw error;
  }
}
