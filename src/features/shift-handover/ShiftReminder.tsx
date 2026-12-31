import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { currentShiftsOptions, needsAction } from "./shiftHandoverApi";

/** Shown to every login from any page while a handover or a receipt is due. */
export function ShiftReminder() {
  const { pathname } = useLocation();
  const { data } = useQuery(currentShiftsOptions);
  const shift = data?.shifts.find(needsAction);
  if (!shift || pathname.startsWith("/shift-handover")) return null;
  return (
    <Link to="/shift-handover" className="ms-auto flex min-h-9 min-w-0 items-center rounded-full bg-amber-100 px-4 text-sm font-semibold text-amber-900 outline-none hover:bg-amber-200 focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-amber-500/20 dark:text-amber-200">
      <span className="truncate">
        {shift.state === "awaiting" ? `استلم شيفت ${shift.employeeName}` : `تسليم شيفت ${shift.employeeName}`}
      </span>
    </Link>
  );
}
