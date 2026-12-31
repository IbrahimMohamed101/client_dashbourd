import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useAuth } from "@/hooks/useAuth";
import { UserRoles } from "@/types/auth";
import { HandOverForm } from "./HandOverForm";
import { ReceiveForm } from "./ReceiveForm";
import { ShiftHistory } from "./ShiftHistory";
import { ShiftRecord, ShiftStateBadge, ShiftTitle } from "./ShiftRecord";
import { ShiftSettings } from "./ShiftSettings";
import {
  currentShiftsOptions, formatShiftDay, formatShiftTime, needsAction, shiftErrorMessage, type CurrentShifts, type Shift,
} from "./shiftHandoverApi";

function ShiftHeading({ shift, showDay }: { shift: Shift; showDay: boolean }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {showDay && <p className="text-sm font-medium">{formatShiftDay(shift.shiftDate)}</p>}
        <ShiftTitle shift={shift} />
      </div>
      <ShiftStateBadge state={shift.state} />
    </div>
  );
}

function OtherShift({ shift, current }: { shift: Shift; current: CurrentShifts }) {
  const [open, setOpen] = useState(false);
  const action = shift.state === "working" ? "سلّم بدري" : shift.handedOver ? "التفاصيل" : null;
  return (
    <li className="p-4">
      <ShiftHeading shift={shift} showDay={shift.shiftDate !== current.shiftDate} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {shift.received ? <>استلمه {shift.received.name} الساعة <bdi>{formatShiftTime(shift.received.at)}</bdi></>
            : shift.handedOver || shift.state === "missed" ? null
              : <>التسليم يفتح الساعة <bdi>{formatShiftTime(shift.opensAt)}</bdi></>}
        </p>
        {action && <Button type="button" variant="outline" className="min-h-11" aria-expanded={open}
          onClick={() => setOpen(value => !value)}>{open ? "إغلاق" : action}</Button>}
      </div>
      {open && action && (
        <div className="mt-4 border-t pt-4">
          {shift.handedOver ? <ShiftRecord shift={shift} /> : <HandOverForm shift={shift} current={current} />}
        </div>
      )}
    </li>
  );
}

function Today({ current }: { current: CurrentShifts }) {
  const actions = current.shifts.filter(needsAction);
  const others = current.shifts.filter(shift => !needsAction(shift));
  return (
    <div className="space-y-6">
      {actions.map(shift => (
        <section key={shift.id + Boolean(shift.handedOver)} aria-label={`شيفت ${shift.employeeName}`} className="space-y-5 rounded-xl border-2 border-primary/40 bg-card p-4 sm:p-6">
          <ShiftHeading shift={shift} showDay={shift.shiftDate !== current.shiftDate} />
          {shift.state === "awaiting"
            ? <ReceiveForm shift={shift} current={current} />
            : <HandOverForm shift={shift} current={current} />}
        </section>
      ))}
      {others.length > 0 && (
        <section aria-label="باقي الشيفتات">
          <h2 className="mb-2 font-bold">{actions.length ? "باقي الشيفتات" : formatShiftDay(current.shiftDate!)}</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {others.map(shift => <OtherShift key={shift.id} shift={shift} current={current} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

type Tab = "today" | "history" | "settings";

export function ShiftHandoverPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === UserRoles.ADMIN || user?.role === UserRoles.SUPERADMIN;
  const [tab, setTab] = useState<Tab>("today");
  const current = useQuery(currentShiftsOptions);
  const tabs: [Tab, string][] = [["today", "النهارده"], ["history", "السجل"], ...(isAdmin ? [["settings", "الشيفتات"] as [Tab, string]] : [])];
  return (
    <main dir="rtl" className="mx-auto w-full max-w-4xl space-y-5 px-4 text-right sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">تسليم الشيفت</h1>
          <p className="mt-1 text-sm text-muted-foreground">اللي ماشي يراجع ويسلّم، واللي بعده يستلم ويبقى مسؤول.</p>
        </div>
        <nav aria-label="أقسام تسليم الشيفت" className="flex gap-1 rounded-lg bg-muted p-1">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}
              className="min-h-11 rounded-md px-4 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-background aria-[current]:text-foreground aria-[current]:shadow-xs">
              {label}
            </button>
          ))}
        </nav>
      </header>
      {tab === "history" ? <ShiftHistory />
        : tab === "settings" ? <ShiftSettings onSaved={() => setTab("today")} />
          : current.data?.configured ? <Today current={current.data} />
            : current.data ? (isAdmin ? <ShiftSettings onSaved={() => setTab("today")} />
              : <EmptyState icon={CalendarClock} title="الشيفتات لسه متسجّلتش" description="المدير يسجّل أسماء الموظفين ومواعيدهم من الصفحة دي." />)
              : current.isError ? (
                <div className="grid gap-3 rounded-xl border p-6 text-center">
                  <p role="alert" className="text-destructive">{shiftErrorMessage(current.error)}</p>
                  <Button type="button" variant="outline" className="mx-auto min-h-11" onClick={() => void current.refetch()}>جرّب تاني</Button>
                </div>
              ) : <p role="status" className="py-16 text-center text-muted-foreground">جاري تحميل الشيفتات…</p>}
    </main>
  );
}
