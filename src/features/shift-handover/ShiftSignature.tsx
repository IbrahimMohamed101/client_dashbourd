import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShiftEmployee } from "./shiftHandoverApi";

/** Tap a name, type the PIN when that employee has one. */
export function ShiftSignature({ legend, employees, employeeId, pin, onEmployee, onPin }: {
  legend: string; employees: ShiftEmployee[]; employeeId: string; pin: string;
  onEmployee: (id: string) => void; onPin: (pin: string) => void;
}) {
  const id = useId();
  const selected = employees.find(employee => employee.id === employeeId);
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-medium">{legend}</legend>
        <div className="flex flex-wrap gap-2">
          {employees.map(employee => (
            <label key={employee.id} className="flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm font-medium transition-colors hover:bg-muted has-checked:border-primary has-checked:bg-primary/10 has-checked:text-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50 dark:has-checked:text-foreground">
              <input type="radio" className="sr-only" name={id} value={employee.id}
                checked={employee.id === employeeId} onChange={() => onEmployee(employee.id)} />
              {employee.name}
            </label>
          ))}
        </div>
      </fieldset>
      {selected?.hasPin && (
        <div className="grid gap-2">
          <Label htmlFor={id + "-pin"}>رقمك السري</Label>
          {/* Not type=password: a shared till must not offer to save it. */}
          <Input id={id + "-pin"} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={4} value={pin}
            className="h-11 w-32 text-center text-lg tracking-[0.4em] [-webkit-text-security:disc]"
            onChange={event => onPin(event.target.value.replace(/[^\d٠-٩]/g, ""))} />
        </div>
      )}
    </div>
  );
}
