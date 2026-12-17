import { useState } from "react";
import { MenuEntityTableTab } from "@/components/pages/menu/MenuEntityTableTab";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useDeleteMenuProductMutation,
  useDuplicateMenuProductMutation,
  useMenuCategoriesQuery,
  useMenuProductsQuery,
  useToggleMenuProductAvailabilityMutation,
} from "@/hooks/useMenuQuery";
import type {
  MenuNutritionFilter,
  MenuProduct,
  MenuProductListParams,
} from "@/types/menuTypes";
import { CatalogNutritionTab } from "../catalog-items/CatalogNutritionTab";
import { getProductColumns } from "../menu-columns";

type CategoryFilter = string | "all";
type NutritionFilter = MenuNutritionFilter | "all";

export function MenuProductsTab({ canWrite = true }: { canWrite?: boolean }) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [nutritionFilter, setNutritionFilter] =
    useState<NutritionFilter>("all");
  // Cheap query used only for the per-status counts shown in the filter.
  const { data: summaryData } = useMenuProductsQuery({ page: 1, limit: 1 });
  const summary = summaryData?.nutritionSummary;
  const { data: categoriesData } = useMenuCategoriesQuery({ limit: 100 });
  const toggleAvailability = useToggleMenuProductAvailabilityMutation();
  const duplicateProduct = useDuplicateMenuProductMutation();
  const categories = categoriesData?.data.items ?? [];

  return (
    <div className="grid gap-5">
      <MenuEntityTableTab<MenuProduct, MenuProductListParams>
        title="المنتجات"
        description="إدارة عناصر القائمة والأسعار والتوفر والخيارات المرتبطة بكل منتج."
        createTo="/menu/products/create"
        createLabel="إضافة منتج"
        searchPlaceholder="بحث في المنتجات..."
        itemsLabel="منتجات"
        emptyMessage="لا توجد منتجات بعد. أضف المنتجات الأساسية لتظهر هنا."
        deleteTitle="حذف المنتج"
        deleteDescription="هل أنت متأكد من حذف هذا المنتج؟ لا يمكن التراجع عن هذا الإجراء."
        columns={(onDelete) =>
          getProductColumns({
            onToggleAvailability: (id, isAvailable) =>
              toggleAvailability.mutate({ id, isAvailable }),
            onDuplicate: (id) => duplicateProduct.mutate(id),
            onDelete,
            canWrite,
          })
        }
        useQuery={useMenuProductsQuery}
        useDeleteMutation={useDeleteMenuProductMutation}
        canWrite={canWrite}
        buildQueryParams={(params) => ({
          ...params,
          categoryId: categoryFilter !== "all" ? categoryFilter : undefined,
          nutritionStatus:
            nutritionFilter !== "all" ? nutritionFilter : undefined,
        })}
        renderToolbarFilters={(resetPagination) => (
          <>
          <Select
            value={nutritionFilter}
            onValueChange={(value) => {
              setNutritionFilter(value as NutritionFilter);
              resetPagination();
            }}
          >
            <SelectTrigger className="w-full md:w-60">
              <SelectValue placeholder="حالة التغذية" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">كل حالات التغذية</SelectItem>
                <SelectItem value="needs_data">
                  ناقص (الكل){summary ? ` · ${summary.missing + summary.incomplete}` : ""}
                </SelectItem>
                <SelectItem value="missing">
                  بدون سجل{summary ? ` · ${summary.missing}` : ""}
                </SelectItem>
                <SelectItem value="incomplete">
                  سجل ببيانات ناقصة{summary ? ` · ${summary.incomplete}` : ""}
                </SelectItem>
                <SelectItem value="complete">
                  فيه سجل مكتمل{summary ? ` · ${summary.complete}` : ""}
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            value={categoryFilter}
            onValueChange={(value) => {
              setCategoryFilter(value as CategoryFilter);
              resetPagination();
            }}
          >
            <SelectTrigger className="w-full md:w-56">
              <SelectValue placeholder="التصنيف" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">كل التصنيفات</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name.ar || category.name.en || category.key}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          </>
        )}
      />
      <CatalogNutritionTab canWrite={canWrite} />
    </div>
  );
}
