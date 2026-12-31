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
  /** Cash this person counted in the drawer; null on shifts signed before it was asked for. */
  cashHalala: number | null;
};
export type Shift = {
  id: string; shiftDate: string; shiftId: string; startsAt: string; opensAt: string; endsAt: string;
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
/** A shift is only its hours; whoever works it picks their name when signing. */
export type ShiftHours = { id: string; start: string; end: string };
export type ShiftSettingsInput = {
  /** pin left out = keep the current one; null = remove it. */
  employees: { id: string; name: string; pin?: string | null }[];
  shifts: ShiftHours[];
};
export type Signing = { employeeId: string; pin?: string };

const base = "/api/dashboard/shift-handovers";
const shiftUrl = (shift: Shift) =>
  `${base}/${encodeURIComponent(shift.shiftDate)}/${encodeURIComponent(shift.shiftId)}`;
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
  queryFn: async () => (await api.get<{ data: { configured: boolean; employees: ShiftEmployee[]; shifts: ShiftHours[] } }>(
    base + "/settings")).data.data,
});
export const saveShiftSettings = (input: ShiftSettingsInput) => api.put(base + "/settings", input);
export const handOverShift = (shift: Shift, body: Signing & {
  items: Omit<ShiftItem, "title">[]; notes: string; cashHalala: number;
}) => api.post(shiftUrl(shift) + "/hand-over", body);
export const receiveShift = (shift: Shift, body: Signing & {
  findings: ShiftFinding[]; notes: string; cashHalala?: number;
}) => api.post(shiftUrl(shift) + "/receive", body);

export const shiftErrorMessage = (cause: unknown) => {
  const { status, message } = parseApiError(cause);
  return status ? message : "تعذر الاتصال بالسيرفر. جرّب تاني.";
};

const KSA = "Asia/Riyadh";
export const formatShiftTime = (at: string) => new Date(at).toLocaleTimeString("ar-SA-u-nu-latn", {
  timeZone: KSA, hour: "numeric", minute: "2-digit" });
export const shiftHoursLabel = (shift: Shift) =>
  `شيفت ${formatShiftTime(shift.startsAt)} – ${formatShiftTime(shift.endsAt)}`;
export const formatShiftDay = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString(
  "ar-SA-u-ca-gregory-nu-latn", { timeZone: KSA, weekday: "long", day: "numeric", month: "long" });

export const formatCash = (halala: number) => `${(halala / 100).toLocaleString("en-US", {
  minimumFractionDigits: halala % 100 ? 2 : 0 })} ريال`;
/** Receiver's count minus the sender's: negative is a shortage. */
export const cashDifference = (shift: Shift) => shift.received && shift.received.cashHalala !== null
  ? shift.received.cashHalala - (shift.handedOver?.cashHalala ?? 0) : 0;
export const cashDifferenceLabel = (difference: number) =>
  `الكاش ${difference < 0 ? "ناقص" : "زيادة"} ${formatCash(Math.abs(difference))}`;

export const needsAction = (shift: Shift) => ["due", "overdue", "awaiting"].includes(shift.state);
/** What a manager opens the history to find. */
export const hasProblem = (shift: Shift) => ["missed", "unreceived"].includes(shift.state)
  || shift.items.some(item => item.status === "issue")
  || Boolean(shift.received?.findings.length)
  || cashDifference(shift) !== 0
  || Boolean(shift.handedOver?.lateMinutes);
