import { Input } from "@/components/ui/input";

/** Riyals as typed on any keypad: Arabic digits and either decimal mark become "123.50". */
const clean = (typed: string) => typed
  .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) & 15))
  .replace(/[,٫]/g, ".")
  .replace(/[^\d.]/g, "");

export function CashInput({ id, value, describedBy, autoFocus, onChange }: {
  id: string; value: string; describedBy?: string; autoFocus?: boolean; onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input id={id} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={9} value={value} autoFocus={autoFocus}
        aria-describedby={describedBy} className="h-12 w-36 text-center text-lg font-semibold tabular-nums"
        onChange={event => onChange(clean(event.target.value))} />
      <span className="text-sm text-muted-foreground">ريال</span>
    </div>
  );
}
