import { queryOptions } from "@tanstack/react-query";
import api from "@/lib/apis";
import { parseApiError } from "@/lib/apiErrors";

export type ShiftState =
  | "upcoming" | "working" | "due" | "overdue" | "missed" | "awaiting" | "unreceived" | "received";
export type ShiftItem = { key: string; title: string; status: "ok" | "issue"; note: string };
export type ShiftFinding = { key: string; note: string };
type Signature = {
  employeeId: string; name: string; at: string; pinVerified: boolean;
  /** Dashboard login used to sign; the API sends it to managers only. */
  account?: string | null;
};
export type Shift = {
  id: string; shiftDate: string; employeeId: string; employeeName: string;
  receiverId: string; receiverName: string; startsAt: string; opensAt: string; endsAt: string;
  state: ShiftState; items: ShiftItem[]; notes: string;
  handedOver: (Signature & { lateMinutes: number }) | null;
  received: (Signature & { findings: ShiftFinding[]; notes: string }) | null;
};
export type ShiftEmployee = { id: string; name: string; hasPin: boolean };
export type ChecklistItem = { key: string; title: string; description: string };
export type CurrentShifts = {
  configured: boolean; shiftDate: string | null; checklist: ChecklistItem[];
  notesField: { title: string; description: string }; employees: ShiftEmployee[]; shifts: Shift[];
};
export type EmployeeSettings = ShiftEmployee & {
  shift: { start: string; end: string; receiverId: string } | null;
};
export type EmployeeSettingsInput = Omit<EmployeeSettings, "hasPin"> & {
  /** Left out = keep the current PIN; null = remove it. */
  pin?: string | null;
};
export type Signing = { employeeId: string; pin?: string };

const base = "/api/dashboard/shift-handovers";
const shiftUrl = (shift: Shift) =>
  `${base}/${encodeURIComponent(shift.shiftDate)}/${encodeURIComponent(shift.employeeId)}`;
export const shiftKey = ["shift-handovers"] as const;

export const currentShiftsOptions = queryOptions({
  queryKey: [...shiftKey, "current"],
  queryFn: async () => (await api.get<{ data: CurrentShifts }>(base + "/current")).data.data,
  // A shift becomes due by the clock alone, and the other person may sign elsewhere.
  refetchInterval: 60_000,
});
export const shiftHistoryOptions = (month: string) => queryOptions({
  queryKey: [...shiftKey, "history", month],
  queryFn: async () => (await api.get<{ data: { month: string; shifts: Shift[] } }>(
    base + "/history", { params: { month } })).data.data,
});
export const shiftSettingsOptions = queryOptions({
  queryKey: [...shiftKey, "settings"],
  queryFn: async () => (await api.get<{ data: { configured: boolean; employees: EmployeeSettings[] } }>(
    base + "/settings")).data.data,
});
export const saveShiftSettings = (employees: EmployeeSettingsInput[]) => api.put(base + "/settings", { employees });
export const handOverShift = (shift: Shift, body: Signing & {
  items: Omit<ShiftItem, "title">[]; notes: string;
}) => api.post(shiftUrl(shift) + "/hand-over", body);
export const receiveShift = (shift: Shift, body: Signing & {
  findings: ShiftFinding[]; notes: string;
}) => api.post(shiftUrl(shift) + "/receive", body);

export const shiftErrorMessage = (cause: unknown) => {
  const { status, message } = parseApiError(cause);
  return status ? message : "تعذر الاتصال بالسيرفر. جرّب تاني.";
};

const KSA = "Asia/Riyadh";
export const formatShiftTime = (at: string) => new Date(at).toLocaleTimeString("ar-SA-u-nu-latn", {
  timeZone: KSA, hour: "numeric", minute: "2-digit" });
export const formatShiftDay = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString(
  "ar-SA-u-ca-gregory-nu-latn", { timeZone: KSA, weekday: "long", day: "numeric", month: "long" });

export const needsAction = (shift: Shift) => ["due", "overdue", "awaiting"].includes(shift.state);
/** What a manager opens the history to find. */
export const hasProblem = (shift: Shift) => ["missed", "unreceived"].includes(shift.state)
  || shift.items.some(item => item.status === "issue")
  || Boolean(shift.received?.findings.length)
  || Boolean(shift.handedOver?.lateMinutes);
