import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { ToastMessage } from "@/components/global/ToastMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseHalalas } from "@/features/pos/posDiscountMath";
import { CashInput } from "./CashInput";
import { ShiftChoice } from "./ShiftChoice";
import { ItemStatus } from "./ShiftRecord";
import { ShiftSignature } from "./ShiftSignature";
import { formatCash, receiveShift, shiftErrorMessage, shiftKey, type CurrentShifts, type Shift } from "./shiftHandoverApi";

export function ReceiveForm({ shift, current }: { shift: Shift; current: CurrentShifts }) {
  const queryClient = useQueryClient();
  const employees = current.employees.filter(employee => employee.id !== shift.handedOver?.employeeId);
  const [employeeId, setEmployeeId] = useState("");
  const [pin, setPin] = useState("");
  const [findings, setFindings] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const handedCash = shift.handedOver?.cashHalala ?? null;
  const [cashMatches, setCashMatches] = useState<boolean>();
  const [cash, setCash] = useState("");
  const countedCash = cashMatches ? handedCash : parseHalalas(cash);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => receiveShift(shift, { employeeId, pin: pin || undefined, notes, cashHalala: countedCash ?? undefined,
      findings: Object.entries(findings).map(([key, note]) => ({ key, note })) }),
    onSuccess: () => ToastMessage("استلمت الشيفت، والسجل اتقفل.", "success"),
    onError: cause => { setError(shiftErrorMessage(cause)); setPin(""); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: shiftKey }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const unexplained = shift.items.find(({ key }) => key in findings && findings[key].trim().length < 3);
    if (unexplained) return setError(`اكتب المشكلة اللي لقيتها في «${unexplained.title}».`);
    if (handedCash !== null) {
      if (cashMatches === undefined) return setError("عدّ الكاش اللي في الدرج وأكّد المبلغ.");
      if (countedCash === null) return setError("اكتب الكاش اللي لقيته في الدرج.");
    }
    const signer = employees.find(employee => employee.id === employeeId);
    if (!signer) return setError("اختار اسمك.");
    if (signer.hasPin && pin.length !== 4) return setError("اكتب رقمك السري (4 أرقام).");
    setError(null);
    save.mutate();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h3 className="font-bold">راجع اللي {shift.handedOver?.name} كتبه</h3>
        <ul className="mt-1 divide-y">
          {shift.items.map(item => {
            const id = `${shift.id}-${item.key}-finding`;
            const found = item.key in findings;
            return (
              <li key={item.key} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <ItemStatus item={item} />
                  <Button type="button" variant={found ? "ghost" : "outline"} className="min-h-11 shrink-0"
                    aria-label={`${found ? "إلغاء المشكلة في" : "لقيت مشكلة في"} ${item.title}`}
                    onClick={() => { setError(null); setFindings(before => {
                      const next = { ...before };
                      if (found) delete next[item.key]; else next[item.key] = "";
                      return next;
                    }); }}>
                    {found ? "إلغاء" : "لقيت مشكلة"}
                  </Button>
                </div>
                {found && (
                  <div className="mt-2 grid gap-2">
                    <Label htmlFor={id}>لقيت إيه؟</Label>
                    <Input id={id} className="h-11" maxLength={300} autoFocus value={findings[item.key]}
                      onChange={event => { const note = event.target.value; setError(null); setFindings(before => ({ ...before, [item.key]: note })); }} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {handedCash !== null && (
          <div className="border-t py-4">
            <fieldset className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <legend className="sr-only">الكاش في الدرج</legend>
              <div className="min-w-0">
                <p className="font-semibold">الكاش في الدرج: <bdi className="tabular-nums">{formatCash(handedCash)}</bdi></p>
                <p id={shift.id + "-cash-description"} className="mt-0.5 text-sm text-muted-foreground">عدّ الفلوس قبل ما تأكد.</p>
              </div>
              <ShiftChoice name={shift.id + "-cash-match"} labels={["المبلغ مظبوط", "المبلغ مختلف"]} value={cashMatches}
                describedBy={shift.id + "-cash-description"} onChange={matches => { setError(null); setCashMatches(matches); }} />
            </fieldset>
            {cashMatches === false && (
              <div className="mt-3 grid gap-2">
                <Label htmlFor={shift.id + "-counted-cash"}>لقيت كام؟</Label>
                <CashInput id={shift.id + "-counted-cash"} autoFocus value={cash}
                  onChange={value => { setError(null); setCash(value); }} />
              </div>
            )}
          </div>
        )}
        {shift.notes && (
          <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="font-semibold">{current.notesField.title}</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{shift.notes}</p>
          </div>
        )}
        <div className="mt-4 grid gap-2">
          <Label htmlFor={shift.id + "-receive-notes"}>ملاحظاتك <span className="font-normal text-muted-foreground">(لو فيه)</span></Label>
          <Textarea id={shift.id + "-receive-notes"} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} />
        </div>
      </div>
      <div className="space-y-4 border-t pt-5">
        <ShiftSignature legend="اختار اسمك (اللي بيستلم)" employees={employees} employeeId={employeeId} pin={pin}
          onEmployee={id => { setEmployeeId(id); setPin(""); setError(null); }} onPin={value => { setPin(value); setError(null); }} />
        <p className="text-sm text-pretty">بعد ما تستلم، {handedCash !== null && "الكاش و"}أي مشكلة مش مكتوبة هنا بقت مسؤوليتك، ومفيش تعديل على السجل.</p>
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" className="min-h-12 w-full text-base sm:w-auto sm:px-8" disabled={save.isPending}>
          {save.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
          استلمت الشيفت
        </Button>
      </div>
    </form>
  );
}
