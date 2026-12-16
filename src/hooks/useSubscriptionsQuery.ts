import {
  fetchSubscriptionsSummary,
  fetchSubscriptionsList,
  fetchSubscriptionDetails,
  freezeSubscription,
  unfreezeSubscription,
  extendSubscription,
  cancelSubscription,
  createSubscription,
  fetchSubscriptionAudit,
  searchSubscriptionsByPhone,
  manualDeductSubscription,
  fetchSubscriptionManualDeductions,
  fetchSubscriptionLifecycle,
  fetchSubscriptionAddonEntitlements,
  skipSubscriptionDay,
  unskipSubscriptionDay,
} from "@/utils/fetchSubscriptionsData";
import {
  queryOptions,
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";

export const subscriptionsSummaryQueryOptions = () =>
  queryOptions({
    queryKey: ["subscriptions-summary"],
    queryFn: fetchSubscriptionsSummary,
    staleTime: 1000 * 60 * 5,
  });

export const subscriptionsListQueryOptions = (
  status: string | null = null,
  page: number = 1,
  limit: number = 20,
  q: string = ""
) =>
  queryOptions({
    queryKey: ["subscriptions-list", { status, page, limit, q }],
    queryFn: () => fetchSubscriptionsList({ status, page, limit, q }),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

export const useSubscriptionsSummaryQuery = () => {
  return useQuery(subscriptionsSummaryQueryOptions());
};

export const useSubscriptionsListQuery = (
  status: string | null = null,
  page: number = 1,
  limit: number = 20,
  q: string = ""
) => {
  return useQuery(subscriptionsListQueryOptions(status, page, limit, q));
};

export const subscriptionDetailsQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["subscription-details", id],
    queryFn: () => fetchSubscriptionDetails(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60 * 5,
  });

export const useSubscriptionDetailsQuery = (id: string) => {
  return useQuery(subscriptionDetailsQueryOptions(id));
};

export const subscriptionAuditQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["subscription-audit", id],
    queryFn: () => fetchSubscriptionAudit(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60,
  });

export const useSubscriptionAuditQuery = (id: string) =>
  useQuery(subscriptionAuditQueryOptions(id));

export const subscriptionLifecycleQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["subscription-lifecycle", id],
    queryFn: () => fetchSubscriptionLifecycle(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60,
  });

export const useSubscriptionLifecycleQuery = (id: string) =>
  useQuery(subscriptionLifecycleQueryOptions(id));

export const subscriptionAddonEntitlementsQueryOptions = (id: string) =>
  queryOptions({
    queryKey: ["subscription-addon-entitlements", id],
    queryFn: () => fetchSubscriptionAddonEntitlements(id),
    enabled: Boolean(id),
    staleTime: 1000 * 60,
  });

export const useSubscriptionAddonEntitlementsQuery = (id: string) =>
  useQuery(subscriptionAddonEntitlementsQueryOptions(id));

export const manualDeductionsQueryOptions = (id: string | null) =>
  queryOptions({
    queryKey: ["subscription-manual-deductions", id],
    queryFn: () => fetchSubscriptionManualDeductions(id as string),
    enabled: Boolean(id),
    staleTime: 1000 * 30,
  });

export const useSubscriptionManualDeductionsQuery = (id: string | null) =>
  useQuery(manualDeductionsQueryOptions(id));

export const useFreezeSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: freezeSubscription,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["subscription-details", variables.id],
      });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
    },
  });
};

export const useUnfreezeSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: unfreezeSubscription,
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["subscription-details", id] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
    },
  });
};

export const useExtendSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: extendSubscription,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["subscription-details", variables.id],
      });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
    },
  });
};

export const useCancelSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cancelSubscription(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["subscription-details", id] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
    },
  });
};

export const useCreateSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSubscription,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });

      const userId =
        variables && typeof variables.userId === "string"
          ? variables.userId
          : null;
      if (userId) {
        queryClient.invalidateQueries({ queryKey: ["user-details", userId] });
        queryClient.invalidateQueries({
          queryKey: ["user-subscriptions", userId],
        });
      }
    },
  });
};

export const useSearchSubscriptionsByPhoneQuery = (phone: string) => {
  return useQuery({
    queryKey: ["subscriptions-search", phone],
    queryFn: () => searchSubscriptionsByPhone(phone),
    enabled: !!phone && phone.length >= 8,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
};

export const useManualDeductSubscriptionMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: manualDeductSubscription,
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["subscription-details", variables.id],
      });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-search"] });
      queryClient.invalidateQueries({ queryKey: ["pickup-quick-day-deduction-options", variables.id] });
      queryClient.invalidateQueries({ queryKey: ["pickup-quick-subscription-search"] });
      queryClient.invalidateQueries({ queryKey: ["operations-board"] });
      queryClient.invalidateQueries({ queryKey: ["subscriptions-summary"] });
      queryClient.invalidateQueries({
        queryKey: ["subscription-manual-deductions", variables.id],
      });
    },
  });
};

const invalidateSubscriptionDayQueries = (
  queryClient: ReturnType<typeof useQueryClient>,
  id: string
) => {
  queryClient.invalidateQueries({ queryKey: ["subscription-details", id] });
  queryClient.invalidateQueries({ queryKey: ["subscriptions-list"] });
};

export const useSkipSubscriptionDayMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) =>
      skipSubscriptionDay(id, date),
    onSuccess: (_, variables) =>
      invalidateSubscriptionDayQueries(queryClient, variables.id),
  });
};

export const useUnskipSubscriptionDayMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) =>
      unskipSubscriptionDay(id, date),
    onSuccess: (_, variables) =>
      invalidateSubscriptionDayQueries(queryClient, variables.id),
  });
};
