import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, TriangleAlert } from "lucide-react";
import { ToastMessage } from "@/components/global/ToastMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShiftSignature } from "./ShiftSignature";
import {
  handOverShift, shiftErrorMessage, shiftKey, type CurrentShifts, type Shift, type ShiftItem,
} from "./shiftHandoverApi";

type Draft = { items: Record<string, { status?: ShiftItem["status"]; note: string }>; notes: string };
const EMPTY: Draft = { items: {}, notes: "" };
const draftKey = (shift: Shift) => "shift-handover:" + shift.id;

// The check is a walk around the restaurant: a refresh half way must not lose it.
function readDraft(shift: Shift): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey(shift)) ?? "null") as Draft | null;
    return saved?.items ? saved : EMPTY;
  } catch { return EMPTY; }
}

const CHOICES = [
  { status: "ok", label: "تمام", icon: Check,
    checked: "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground" },
  { status: "issue", label: "فيه مشكلة", icon: TriangleAlert,
    checked: "has-checked:border-destructive has-checked:bg-destructive has-checked:text-white" },
] as const;

export function HandOverForm({ shift, current }: { shift: Shift; current: CurrentShifts }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => readDraft(shift));
  const [employeeId, setEmployeeId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try { localStorage.setItem(draftKey(shift), JSON.stringify(draft)); } catch { /* storage is a convenience */ }
  }, [draft, shift]);
  const save = useMutation({
    mutationFn: () => handOverShift(shift, { employeeId, pin: pin || undefined, notes: draft.notes,
      items: current.checklist.map(({ key }) => ({ key, status: draft.items[key].status!, note: draft.items[key].note })) }),
    onSuccess: () => {
      localStorage.removeItem(draftKey(shift));
      ToastMessage("الشيفت اتسلّم. اللي بعدك يستلمه من نفس الصفحة.", "success");
    },
    onError: cause => { setError(shiftErrorMessage(cause)); setPin(""); },
    onSettled: () => queryClient.invalidateQueries({ queryKey: shiftKey }),
  });
  const setItem = (key: string, change: Partial<Draft["items"][string]>) => {
    setError(null);
    setDraft(before => ({ ...before,
      items: { ...before.items, [key]: { ...(before.items[key] ?? { note: "" }), ...change } } }));
  };
  const reviewed = current.checklist.filter(({ key }) => draft.items[key]?.status).length;
  const needsPin = current.employees.find(employee => employee.id === employeeId)?.hasPin;

  function submit(event: FormEvent) {
    event.preventDefault();
    const missing = current.checklist.find(({ key }) => !draft.items[key]?.status);
    const unexplained = current.checklist.find(({ key }) =>
      draft.items[key]?.status === "issue" && draft.items[key].note.trim().length < 3);
    if (missing) return setError(`لسه مراجعتش «${missing.title}».`);
    if (unexplained) return setError(`اكتب المشكلة في «${unexplained.title}».`);
    if (!employeeId) return setError("اختار اسمك.");
    if (needsPin && pin.length !== 4) return setError("اكتب رقمك السري (4 أرقام).");
    setError(null);
    save.mutate();
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 className="font-bold">راجع قبل ما تسلّم</h3>
          <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">{reviewed} من {current.checklist.length}</p>
        </div>
        <ul className="divide-y">
          {current.checklist.map(({ key, title, description }) => {
            const item = draft.items[key];
            const id = `${shift.id}-${key}`;
            return (
              <li key={key} className="py-4">
                <fieldset className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <legend className="sr-only">{title}</legend>
                  <div className="min-w-0">
                    <p className="font-semibold" aria-hidden="true">{title}</p>
                    <p id={id + "-description"} className="mt-0.5 text-sm text-pretty text-muted-foreground">{description}</p>
                  </div>
                  <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-64">
                    {CHOICES.map(({ status, label, icon: Icon, checked }) => (
                      <label key={status} className={"flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors hover:border-foreground/40 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 " + checked}>
                        <input type="radio" className="sr-only" name={id} checked={item?.status === status}
                          aria-describedby={id + "-description"} onChange={() => setItem(key, { status })} />
                        <Icon aria-hidden="true" className="size-4" /> {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {item?.status === "issue" && (
                  <div className="mt-3 grid gap-2">
                    <Label htmlFor={id + "-note"}>إيه المشكلة؟</Label>
                    <Input id={id + "-note"} className="h-11" maxLength={300} value={item.note} autoFocus={!item.note}
                      onChange={event => setItem(key, { note: event.target.value })} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="grid gap-2 border-t pt-4">
          <Label htmlFor={shift.id + "-notes"} className="text-base font-semibold">
            {current.notesField.title} <span className="text-sm font-normal text-muted-foreground">(لو فيه)</span>
          </Label>
          <p id={shift.id + "-notes-description"} className="text-sm text-muted-foreground">{current.notesField.description}</p>
          <Textarea id={shift.id + "-notes"} aria-describedby={shift.id + "-notes-description"} maxLength={1000} value={draft.notes}
            onChange={event => { const notes = event.target.value; setDraft(before => ({ ...before, notes })); }} />
        </div>
      </div>
      <div className="space-y-4 border-t pt-5">
        <ShiftSignature legend="اختار اسمك (اللي بيسلّم)" employees={current.employees} employeeId={employeeId} pin={pin}
          onEmployee={id => { setEmployeeId(id); setPin(""); setError(null); }} onPin={value => { setPin(value); setError(null); }} />
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" className="min-h-12 w-full text-base sm:w-auto sm:px-8" disabled={save.isPending}>
          {save.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
          سلّم الشيفت
        </Button>
      </div>
    </form>
  );
}
