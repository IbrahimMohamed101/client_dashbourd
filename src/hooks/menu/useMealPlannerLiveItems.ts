import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { mealPlannerErrorMessage } from "@/components/pages/menu/meal-builder/mealPlannerV2Utils";
import {
  addLiveItem,
  getLiveItems,
  setLiveItemOpen,
  type LiveItemsData,
} from "@/utils/fetchMealPlannerLiveItems";
import {
  MEAL_PLANNER_LIVE_ITEMS_KEY,
  MENU_PRODUCTS_QUERY_KEY,
  SUBSCRIPTION_MENU_INVALIDATION_KEYS,
} from "./menuProductInvalidation";

const LIVE_ITEMS_QUERY_KEY = [MEAL_PLANNER_LIVE_ITEMS_KEY];

export const useMealPlannerLiveItemsQuery = () =>
  useQuery({ queryKey: LIVE_ITEMS_QUERY_KEY, queryFn: getLiveItems });

function useInvalidateMenus() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [
        ...SUBSCRIPTION_MENU_INVALIDATION_KEYS,
        ["menu.options"],
        [MENU_PRODUCTS_QUERY_KEY],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey }))
    );
}

export function useSetLiveItemOpenMutation() {
  const queryClient = useQueryClient();
  const invalidateMenus = useInvalidateMenus();

  return useMutation({
    mutationFn: setLiveItemOpen,
    onSuccess: (item) => {
      queryClient.setQueryData<LiveItemsData>(LIVE_ITEMS_QUERY_KEY, (current) =>
        current && {
          ...current,
          cards: current.cards.map((card) => ({
            ...card,
            items: card.items.map((row) =>
              row.id === item.id && row.type === item.type ? item : row
            ),
          })),
        }
      );
      const name = item.name.ar || item.name.en;
      if (item.isOpen) toast.success(`تم فتح «${name}» وظهر للعملاء`);
      else toast.success(`تم قفل «${name}» واختفى من منيو الاشتراكات`);
      void invalidateMenus();
    },
    onError: (error) => {
      toast.error(mealPlannerErrorMessage(error, "تعذر تغيير حالة الصنف"));
      void queryClient.invalidateQueries({ queryKey: LIVE_ITEMS_QUERY_KEY });
    },
  });
}

export function useAddLiveItemMutation() {
  const invalidateMenus = useInvalidateMenus();

  return useMutation({
    mutationFn: addLiveItem,
    onSuccess: (item) => {
      toast.success(`تمت إضافة «${item.name.ar || item.name.en}» وظهر للعملاء`);
      void invalidateMenus();
    },
    onError: (error) => {
      toast.error(mealPlannerErrorMessage(error, "تعذر إضافة الصنف"));
    },
  });
}
