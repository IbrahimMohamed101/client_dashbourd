import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getCurrentKSAMonth } from "@/utils/ksaDate";
import { ShiftRecord, ShiftStateBadge, ShiftTitle } from "./ShiftRecord";
import { cashDifference, cashDifferenceLabel, formatCash, formatShiftDay, hasProblem, shiftErrorMessage, shiftHistoryOptions, type Shift } from "./shiftHandoverApi";

function historyHint(shift: Shift) {
  const issues = shift.items.filter(item => item.status === "issue").length + (shift.received?.findings.length ?? 0);
  return [["", "مشكلة", "مشكلتين"][issues] ?? `${issues} مشاكل`,
    cashDifference(shift) ? cashDifferenceLabel(cashDifference(shift)) : "",
    shift.handedOver?.lateMinutes ? `متأخر ${shift.handedOver.lateMinutes} د` : ""].filter(Boolean).join(" · ");
}

export function ShiftHistory() {
  const [month, setMonth] = useState(getCurrentKSAMonth);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const history = useQuery(shiftHistoryOptions(month));
  const all = history.data?.shifts ?? [];
  const problems = all.filter(hasProblem);
  const days = new Map<string, Shift[]>();
  for (const shift of problemsOnly ? problems : all) {
    days.set(shift.shiftDate, [...(days.get(shift.shiftDate) ?? []), shift]);
  }
  return (
    <section aria-label="سجل التسليم" className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="shift-month">الشهر</Label>
          <Input id="shift-month" type="month" className="h-11 w-44" value={month} max={getCurrentKSAMonth()}
            onChange={event => { if (event.target.value) setMonth(event.target.value); }} />
        </div>
        <Button type="button" variant={problemsOnly ? "default" : "outline"} className="min-h-11 px-4" aria-pressed={problemsOnly}
          onClick={() => setProblemsOnly(value => !value)}>
          اللي فيها مشاكل بس {history.data && <span className="tabular-nums">({problems.length})</span>}
        </Button>
      </div>
      {history.isError ? (
        <div className="grid gap-3 rounded-xl border p-6 text-center">
          <p role="alert" className="text-destructive">{shiftErrorMessage(history.error)}</p>
          <Button type="button" variant="outline" className="mx-auto min-h-11" onClick={() => void history.refetch()}>جرّب تاني</Button>
        </div>
      ) : history.isPending ? (
        <p role="status" className="py-16 text-center text-muted-foreground">جاري تحميل السجل…</p>
      ) : days.size === 0 ? (
        <EmptyState icon={CalendarDays} title={problemsOnly && all.length ? "مفيش مشاكل في الشهر ده" : "مفيش تسليمات في الشهر ده"}
          description={problemsOnly && all.length ? "كل الشيفتات اتسلّمت واتستلمت من غير ملاحظات." : "أول ما شيفت يتسلّم هيظهر هنا."} />
      ) : [...days].map(([date, shifts]) => (
        <div key={date}>
          <h2 className="mb-2 font-bold">{formatShiftDay(date)}</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {shifts.map(shift => (
              <li key={shift.id}>
                <details className="group">
                  <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1 basis-48"><ShiftTitle shift={shift} /></span>
                    {typeof shift.handedOver?.cashHalala === "number" && !cashDifference(shift) && (
                      <span className="text-sm text-muted-foreground">الكاش <bdi className="tabular-nums">{formatCash(shift.handedOver.cashHalala)}</bdi></span>
                    )}
                    {historyHint(shift) && <span className="text-sm font-medium text-destructive dark:text-foreground">{historyHint(shift)}</span>}
                    <ShiftStateBadge state={shift.state} />
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="border-t px-4 py-4"><ShiftRecord shift={shift} /></div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
