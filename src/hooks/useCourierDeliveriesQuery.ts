import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  DashboardOpsActionRequest,
  QueueAction,
} from "@/types/dashboardOpsTypes";
import {
  deductCourierDeliveryAddon,
  executeCourierDeliveryAction,
  fetchCourierDeliveryList,
} from "@/utils/fetchCourierDeliveries";

export const courierDeliveryKeys = {
  all: ["courier-deliveries"] as const,
  list: (date: string) => ["courier-deliveries", "list", date] as const,
};

export const useCourierDeliveryListQuery = (date: string) =>
  useQuery({
    queryKey: courierDeliveryKeys.list(date),
    queryFn: () => fetchCourierDeliveryList(date),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
    staleTime: 15_000,
  });

export const useCourierDeliveryActionMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      action,
      payload,
      actionDef,
    }: {
      action: string;
      payload: DashboardOpsActionRequest;
      actionDef?: QueueAction;
      itemId: string;
    }) => executeCourierDeliveryAction({ action, payload, actionDef }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: courierDeliveryKeys.all,
        refetchType: "active",
      });
      await queryClient.invalidateQueries({
        queryKey: ["accounting-daily-report"],
        refetchType: "active",
      });
      toast.success("تم تحديث حالة التوصيل وعرض أحدث بيانات الخادم.");
    },
    onError: (
      error: Error & {
        response?: {
          data?: { message?: string; error?: string; code?: string };
        };
      }
    ) => {
      const backendMessage =
        error?.response?.data?.message || error?.response?.data?.error;
      toast.error(backendMessage || "تعذر تحديث حالة التوصيل. حاول مرة أخرى.");
    },
  });
};

export const useDeductDeliveryAddonMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deductCourierDeliveryAddon,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: courierDeliveryKeys.all,
        refetchType: "active",
      });
      toast.success(
        result?.alreadyDeducted && !result?.deducted
          ? "حصة اليوم مخصومة بالفعل."
          : "تم خصم حصة اليوم من رصيد الإضافة."
      );
    },
    onError: (error: unknown) => {
      const data =
        error && typeof error === "object" && "response" in error
          ? (error as {
              response?: {
                data?: { message?: string; messageAr?: string; error?: { message?: string; code?: string } };
              };
            }).response?.data
          : null;
      const code = data?.error?.code;
      toast.error(
        (code && DEDUCT_ERROR_MESSAGES[code]) ||
          data?.messageAr ||
          "تعذر خصم الإضافة؛ أعد تحميل الصفحة وحاول مرة أخرى."
      );
    },
  });
};

const DEDUCT_ERROR_MESSAGES: Record<string, string> = {
  NO_ADDON_BALANCE: "رصيد الإضافة انتهى",
  NOT_TODAY: "الخصم متاح لطلب اليوم فقط",
  DAY_NOT_DEDUCTIBLE: "حالة الطلب لا تسمح بالخصم",
  SUBSCRIPTION_NOT_CURRENT: "الاشتراك خارج فترة الصلاحية",
  STACKING_EXTRA_MANAGED_SEPARATELY: "إضافات الحاوية لها معالجة مستقلة",
  ADDON_BALANCE_MISSING: "رصيد الإضافة غير متاح — يحتاج مراجعة",
  ADDON_DEDUCTION_CONFLICT: "الرصيد اتغير؛ أعد التحميل وحاول مرة أخرى",
  FORBIDDEN: "صلاحيتك لا تسمح بالخصم",
};
