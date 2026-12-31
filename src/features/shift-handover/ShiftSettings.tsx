import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { ToastMessage } from "@/components/global/ToastMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  saveShiftSettings, shiftErrorMessage, shiftKey, shiftSettingsOptions, type EmployeeSettings,
} from "./shiftHandoverApi";

type Row = EmployeeSettings & { pin?: string | null };
// The restaurant's three nine-hour shifts; the manager only fills in the names.
const FIRST_SETUP: Row[] = [
  { id: "shift-1", name: "", hasPin: false, shift: { start: "09:00", end: "18:00", receiverId: "shift-3" } },
  { id: "shift-2", name: "", hasPin: false, shift: { start: "13:00", end: "22:00", receiverId: "shift-3" } },
  { id: "shift-3", name: "", hasPin: false, shift: { start: "17:00", end: "02:00", receiverId: "shift-1" } },
];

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
    initial={settings.data.configured ? settings.data.employees : FIRST_SETUP} />;
}

function SettingsForm({ initial, onSaved }: { initial: Row[]; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => saveShiftSettings(rows.map(({ id, name, shift, pin }) =>
      ({ id, name, shift, ...(pin === "" || pin === undefined ? {} : { pin }) }))),
    onSuccess: async () => {
      ToastMessage("الشيفتات اتحفظت.", "success");
      await queryClient.invalidateQueries({ queryKey: shiftKey });
      onSaved();
    },
    onError: cause => setError(shiftErrorMessage(cause)),
  });
  const edit = (id: string, change: Partial<Row>) => {
    setError(null);
    setRows(before => before.map(row => row.id === id ? { ...row, ...change } : row));
  };
  const remove = (id: string) => setRows(before => before.filter(row => row.id !== id).map(row =>
    row.shift?.receiverId === id ? { ...row, shift: { ...row.shift, receiverId: "" } } : row));
  function submit(event: FormEvent) {
    event.preventDefault();
    const unnamed = rows.find(row => row.name.trim().length < 2);
    const noReceiver = rows.find(row => row.shift && !row.shift.receiverId);
    const badPin = rows.find(row => row.pin && row.pin.length !== 4);
    if (unnamed) return setError("اكتب اسم كل موظف.");
    if (noReceiver) return setError(`اختار ${noReceiver.name} بيسلّم لمين.`);
    if (badPin) return setError(`الرقم السري لـ${badPin.name} لازم يكون 4 أرقام.`);
    setError(null);
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <p className="max-w-prose text-sm text-pretty text-muted-foreground">
        التسليم بيفتح في آخر ساعة من كل شيفت. الرقم السري بيثبت إن الموظف نفسه هو اللي وقّع، خصوصًا لو الجهاز مشترك.
      </p>
      <ul className="space-y-4">
        {rows.map((row, index) => {
          const id = "shift-employee-" + row.id;
          const { shift } = row;
          return (
            <li key={row.id}>
              <fieldset className="rounded-xl border bg-card p-4">
                <legend className="sr-only">{row.name || `موظف ${index + 1}`}</legend>
                <div className="grid items-end gap-4 sm:grid-cols-[1fr_auto_auto]">
                  <div className="grid gap-1.5">
                    <Label htmlFor={id + "-name"}>اسم الموظف</Label>
                    <Input id={id + "-name"} className="h-11" maxLength={60} value={row.name} onChange={event => edit(row.id, { name: event.target.value })} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={id + "-pin"}>{row.hasPin && row.pin !== null ? "رقم سري جديد" : "رقم سري (4 أرقام)"}</Label>
                    <div className="flex gap-2">
                      <Input id={id + "-pin"} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={4} className="h-11 w-36 text-center"
                        placeholder={row.pin === null ? "هيتشال" : row.hasPin ? "متسجّل" : "اختياري"} value={row.pin ?? ""}
                        onChange={event => edit(row.id, { pin: event.target.value.replace(/[^\d٠-٩]/g, "") })} />
                      {row.hasPin && (
                        <Button type="button" variant="ghost" className="min-h-11"
                          onClick={() => edit(row.id, { pin: row.pin === null ? undefined : null })}>
                          {row.pin === null ? "تراجع" : "شيله"}
                        </Button>
                      )}
                    </div>
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="size-11" disabled={rows.length === 1}
                    aria-label={`حذف ${row.name || `موظف ${index + 1}`}`} title="حذف" onClick={() => remove(row.id)}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <label className="mt-3 flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-5 accent-primary" checked={Boolean(shift)}
                    onChange={event => edit(row.id, { shift: event.target.checked ? { start: "09:00", end: "18:00", receiverId: "" } : null })} />
                  ليه شيفت ثابت <span className="text-muted-foreground">(سيبها فاضية للموظف البديل)</span>
                </label>
                {shift && (
                  <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {([["start", "من"], ["end", "إلى"]] as const).map(([key, label]) => (
                      <div key={key} className="grid gap-1.5">
                        <Label htmlFor={`${id}-${key}`}>{label}</Label>
                        <Input id={`${id}-${key}`} type="time" required className="h-11" value={shift[key]}
                          onChange={event => edit(row.id, { shift: { ...shift, [key]: event.target.value } })} />
                      </div>
                    ))}
                    <div className="col-span-2 grid gap-1.5 sm:col-span-1">
                      <Label htmlFor={id + "-receiver"}>بيسلّم لـ</Label>
                      <select id={id + "-receiver"} value={shift.receiverId}
                        className="h-11 w-full rounded-md border border-input bg-background px-2.5 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
                        onChange={event => edit(row.id, { shift: { ...shift, receiverId: event.target.value } })}>
                        <option value="" disabled>اختار</option>
                        {rows.map((other, position) => other.id === row.id ? null
                          : <option key={other.id} value={other.id}>{other.name || `موظف ${position + 1}`}</option>)}
                      </select>
                    </div>
                  </div>
                )}
              </fieldset>
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" className="min-h-11" disabled={rows.length >= 20}
        onClick={() => setRows(before => [...before, { id: `employee-${Date.now()}`, name: "", hasPin: false, shift: null }])}>
        <Plus aria-hidden="true" /> إضافة موظف
      </Button>
      <div className="space-y-3 border-t pt-5">
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" className="min-h-12 w-full text-base sm:w-auto sm:px-8" disabled={save.isPending}>
          {save.isPending && <Loader2 aria-hidden="true" className="animate-spin" />} حفظ الشيفتات
        </Button>
      </div>
    </form>
  );
}
