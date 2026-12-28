import api from "@/lib/apis";
import { parseApiError } from "@/lib/apiErrors";

export type StaffMealToday = { at: string; invoiceNumber: string; name: string; variantLabel: string };
/** What the cashier sees when picking a member. */
export type StaffPick = {
  id: string; code: string; name: string; jobTitle: string | null;
  discountPercent: number; mealsPerDay: number; mealsToday: StaffMealToday[];
  /** The profile belongs to the signed-in cashier, who may not serve themselves. */
  selfService: boolean;
};
export type StaffMember = {
  id: string; code: string; name: string; jobTitle: string | null; phone: string | null;
  discountPercent: number; mealsPerDay: number; isActive: boolean; dashboardUserId: string | null;
};
export type StaffInput = Omit<StaffMember, "id" | "code">;
export type StaffTotals = {
  invoiceCount: number; paidHalalas: number; discountHalalas: number;
  mealCount: number; mealValueHalalas: number;
};
export type StaffReportRow = StaffTotals & {
  id: string; code: string; name: string; jobTitle: string | null; isActive: boolean;
};
export type StaffReport = { month: string; members: StaffReportRow[]; totals: StaffTotals };
export type StaffEntry = Omit<StaffTotals, "invoiceCount"> & {
  invoiceId: string; number: string; issuedAt: string; businessDate: string; cashier: string | null;
  discountPercent: number; method: string | null;
  lines: { id: string; parentLineId: string | null; name: string; variantLabel: string; quantity: number;
    returnedQuantity: number; beforeDiscountHalalas: number; paidHalalas: number; freeMeal: boolean }[];
};
export type StaffStatement = { month: string; member: StaffMember; totals: StaffTotals; entries: StaffEntry[] };

const base = "/api/dashboard/pos/staff";
export const staffKey = ["pos-staff"] as const;

export async function fetchStaffForCashier() {
  return (await api.get<{ data: { businessDate: string; members: StaffPick[] } }>(base)).data.data;
}
export async function fetchStaffManagement() {
  return (await api.get<{ data: { members: StaffMember[]; logins: { id: string; label: string }[] } }>(
    base + "/manage")).data.data;
}
export async function fetchStaffReport(month: string) {
  return (await api.get<{ data: StaffReport }>(base + "/report", { params: { month } })).data.data;
}
export async function fetchStaffStatement(id: string, month: string) {
  return (await api.get<{ data: StaffStatement }>(
    base + "/" + encodeURIComponent(id) + "/statement", { params: { month } })).data.data;
}
export async function saveStaffMember(input: StaffInput, id?: string) {
  const res = id
    ? await api.patch<{ data: StaffMember }>(base + "/" + encodeURIComponent(id), input)
    : await api.post<{ data: StaffMember }>(base, input);
  return res.data.data;
}
export const staffErrorMessage = (cause: unknown) =>
  parseApiError(cause).message || "تعذر الاتصال بالسيرفر. جرّب تاني.";

export const staffMealAvailable = (member: StaffPick) => member.mealsToday.length < member.mealsPerDay;
export function staffMealStatus(member: StaffPick) {
  if (member.mealsPerDay === 0) return "ملوش وجبة مجانية";
  if (staffMealAvailable(member)) return "وجبة النهارده متاحة";
  const last = member.mealsToday[member.mealsToday.length - 1];
  return `أخد وجبة النهارده الساعة ${formatStaffTime(last.at)}`;
}
export const formatStaffTime = (at: string) => new Date(at).toLocaleTimeString("ar-SA-u-nu-latn", {
  timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" });
