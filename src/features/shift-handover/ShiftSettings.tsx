import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ToastMessage } from "@/components/global/ToastMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  saveShiftSettings, shiftErrorMessage, shiftKey, shiftSettingsOptions, type ShiftEmployee, type ShiftHours,
} from "./shiftHandoverApi";

type Row = ShiftEmployee & { pin?: string | null };
type Settings = { employees: Row[]; shifts: ShiftHours[] };
const newRow = (id: string): Row => ({ id, name: "", hasPin: false });
// The restaurant's three nine-hour shifts; the manager only fills in the names.
const FIRST_SETUP: Settings = {
  employees: ["employee-1", "employee-2", "employee-3"].map(newRow),
  shifts: [
    { id: "shift-1", start: "09:00", end: "18:00" },
    { id: "shift-2", start: "13:00", end: "22:00" },
    { id: "shift-3", start: "17:00", end: "02:00" },
  ],
};

export function ShiftSettings({ onSaved }: { onSaved: () => void }) {
  const settings = useQuery({ ...shiftSettingsOptions, refetchOnWindowFocus: false });
  if (settings.isError) {
    return (
      <div className="grid gap-3 rounded-xl border p-6 text-center">
        <p role="alert" className="text-destructive">{shiftErrorMessage(settings.error)}</p>
        <Button type="button" variant="outline" className="mx-auto min-h-11" onClick={() => void settings.refetch()}>جرّب تاني</Button>
      </div>
    );
  }
  if (!settings.data) return <p role="status" className="py-16 text-center text-muted-foreground">جاري تحميل الإعدادات…</p>;
  return <SettingsForm key={settings.dataUpdatedAt} onSaved={onSaved}
    initial={settings.data.configured ? settings.data : FIRST_SETUP} />;
}

function SettingsForm({ initial, onSaved }: { initial: Settings; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [employees, setEmployees] = useState(initial.employees);
  const [shifts, setShifts] = useState(initial.shifts);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => saveShiftSettings({ shifts, employees: employees.map(({ id, name, pin }) =>
      ({ id, name, ...(pin === "" || pin === undefined ? {} : { pin }) })) }),
    onSuccess: async () => {
      ToastMessage("الإعدادات اتحفظت.", "success");
      await queryClient.invalidateQueries({ queryKey: shiftKey });
      onSaved();
    },
    onError: cause => setError(shiftErrorMessage(cause)),
  });
  const editEmployee = (id: string, change: Partial<Row>) => {
    setError(null);
    setEmployees(before => before.map(row => row.id === id ? { ...row, ...change } : row));
  };
  const editShift = (id: string, change: Partial<ShiftHours>) => {
    setError(null);
    setShifts(before => before.map(row => row.id === id ? { ...row, ...change } : row));
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    const badPin = employees.find(row => row.pin && row.pin.length !== 4);
    if (employees.some(row => row.name.trim().length < 2)) return setError("اكتب اسم كل موظف، أو احذف الخانة الفاضية.");
    if (badPin) return setError(`الرقم السري لـ${badPin.name} لازم يكون 4 أرقام.`);
    setError(null);
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-8">
      <section aria-labelledby="shift-hours-title">
        <h2 id="shift-hours-title" className="font-bold">مواعيد الشيفتات</h2>
        <p className="mt-1 text-sm text-muted-foreground">التسليم بيفتح في آخر ساعة من كل شيفت.</p>
        <ul className="mt-3 divide-y rounded-xl border bg-card">
          {shifts.map((shift, index) => (
            <li key={shift.id}>
              <fieldset className="flex items-end gap-3 p-4">
                <legend className="sr-only">شيفت {index + 1}</legend>
                {([["start", "من"], ["end", "إلى"]] as const).map(([key, label]) => (
                  <div key={key} className="grid min-w-0 flex-1 gap-1.5 sm:max-w-48">
                    <Label htmlFor={`${shift.id}-${key}`}>{label}</Label>
                    <Input id={`${shift.id}-${key}`} type="time" required className="h-11" value={shift[key]}
                      onChange={event => editShift(shift.id, { [key]: event.target.value })} />
                  </div>
                ))}
                <Button type="button" variant="ghost" size="icon" className="ms-auto size-11" disabled={shifts.length === 1}
                  aria-label={`حذف شيفت ${index + 1}`} title="حذف"
                  onClick={() => { setError(null); setShifts(before => before.filter(row => row.id !== shift.id)); }}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </fieldset>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="mt-3 min-h-11" disabled={shifts.length >= 6}
          onClick={() => setShifts(before => [...before, { id: `shift-${Date.now()}`, start: "", end: "" }])}>
          <Plus aria-hidden="true" /> إضافة شيفت
        </Button>
      </section>
      <section aria-labelledby="shift-employees-title">
        <h2 id="shift-employees-title" className="font-bold">الموظفين</h2>
        <p className="mt-1 max-w-prose text-sm text-pretty text-muted-foreground">
          أي موظف هنا يقدر يختار اسمه في أي شيفت. الرقم السري بيثبت إنه هو اللي وقّع، خصوصًا لو الجهاز مشترك.
        </p>
        <ul className="mt-3 divide-y rounded-xl border bg-card">
          {employees.map((row, index) => (
            <li key={row.id}>
              <fieldset className="grid grid-cols-[1fr_auto] items-end gap-3 p-4 sm:grid-cols-[1fr_auto_auto]">
                <legend className="sr-only">{row.name || `موظف ${index + 1}`}</legend>
                <div className="col-span-2 grid gap-1.5 sm:col-span-1">
                  <Label htmlFor={row.id + "-name"}>اسم الموظف</Label>
                  <Input id={row.id + "-name"} className="h-11" maxLength={60} value={row.name}
                    onChange={event => editEmployee(row.id, { name: event.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={row.id + "-pin"}>{row.hasPin && row.pin !== null ? "رقم سري جديد" : "رقم سري (4 أرقام)"}</Label>
                  <div className="flex gap-2">
                    <Input id={row.id + "-pin"} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={4} className="h-11 w-36 text-center"
                      placeholder={row.pin === null ? "هيتشال" : row.hasPin ? "متسجّل" : "اختياري"} value={row.pin ?? ""}
                      onChange={event => editEmployee(row.id, { pin: event.target.value.replace(/[^\d٠-٩]/g, "") })} />
                    {row.hasPin && (
                      <Button type="button" variant="ghost" className="min-h-11"
                        onClick={() => editEmployee(row.id, { pin: row.pin === null ? undefined : null })}>
                        {row.pin === null ? "تراجع" : "شيله"}
                      </Button>
                    )}
                  </div>
                </div>
                <Button type="button" variant="ghost" size="icon" className="size-11" disabled={employees.length <= 2}
                  aria-label={`حذف ${row.name || `موظف ${index + 1}`}`} title="حذف"
                  onClick={() => { setError(null); setEmployees(before => before.filter(other => other.id !== row.id)); }}>
                  <Trash2 aria-hidden="true" />
                </Button>
              </fieldset>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="mt-3 min-h-11" disabled={employees.length >= 30}
          onClick={() => setEmployees(before => [...before, newRow(`employee-${Date.now()}`)])}>
          <Plus aria-hidden="true" /> إضافة موظف
        </Button>
      </section>
      <div className="space-y-3 border-t pt-5">
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" className="min-h-12 w-full text-base sm:w-auto sm:px-8" disabled={save.isPending}>
          {save.isPending && <Loader2 aria-hidden="true" className="animate-spin" />} حفظ
        </Button>
      </div>
    </form>
  );
}
