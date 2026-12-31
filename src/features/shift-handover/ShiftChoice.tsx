import { Check, TriangleAlert } from "lucide-react";

const CHOICES = [
  { good: true, icon: Check,
    checked: "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground" },
  { good: false, icon: TriangleAlert,
    checked: "has-checked:border-destructive has-checked:bg-destructive has-checked:text-white" },
] as const;

/** Good or not, one tap. `value` stays undefined until something is picked. */
export function ShiftChoice({ name, labels, value, describedBy, onChange }: {
  name: string; labels: [good: string, bad: string]; value: boolean | undefined; describedBy: string;
  onChange: (good: boolean) => void;
}) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-64">
      {CHOICES.map(({ good, icon: Icon, checked }) => (
        <label key={String(good)} className={"flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors hover:border-foreground/40 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 " + checked}>
          <input type="radio" className="sr-only" name={name} checked={value === good}
            aria-describedby={describedBy} onChange={() => onChange(good)} />
          <Icon aria-hidden="true" className="size-4" /> {labels[good ? 0 : 1]}
        </label>
      ))}
    </div>
  );
}
