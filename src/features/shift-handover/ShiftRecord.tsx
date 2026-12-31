import { Check, TriangleAlert } from "lucide-react";
import { formatShiftTime, type Shift, type ShiftItem, type ShiftState } from "./shiftHandoverApi";

const GOOD = "bg-primary/10 text-primary dark:bg-primary/30 dark:text-foreground";
const WAITING = "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200";
const BAD = "bg-destructive/10 text-destructive dark:bg-destructive/25 dark:text-foreground";
const QUIET = "bg-muted text-muted-foreground";
const STATES: Record<ShiftState, [label: string, style: string]> = {
  upcoming: ["لسه مبدأش", QUIET],
  working: ["شغال دلوقتي", QUIET],
  due: ["وقت التسليم", WAITING],
  overdue: ["متأخر في التسليم", BAD],
  awaiting: ["مستني الاستلام", WAITING],
  received: ["اتسلّم واتستلم", GOOD],
  missed: ["متسلّمش", BAD],
  unreceived: ["محدش استلمه", BAD],
};

export function ShiftStateBadge({ state }: { state: ShiftState }) {
  const [label, style] = STATES[state];
  return <span className={"inline-flex shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap " + style}>{label}</span>;
}

export function ShiftTitle({ shift }: { shift: Shift }) {
  return (
    <span className="min-w-0">
      <span className="block font-bold break-words">{shift.employeeName} <span className="font-normal text-muted-foreground">بيسلّم</span> {shift.receiverName}</span>
      <span className="block text-sm text-muted-foreground tabular-nums">
        من <bdi>{formatShiftTime(shift.startsAt)}</bdi> إلى <bdi>{formatShiftTime(shift.endsAt)}</bdi>
      </span>
    </span>
  );
}

export function ItemStatus({ item }: { item: ShiftItem }) {
  const ok = item.status === "ok";
  const Icon = ok ? Check : TriangleAlert;
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon aria-hidden="true" className={"mt-1 size-4 shrink-0 " + (ok ? "text-primary dark:text-foreground" : "text-destructive")} />
      <div className="min-w-0">
        <p className="font-medium">{item.title} <span className="sr-only">{ok ? "تمام" : "فيه مشكلة"}</span></p>
        {item.note && <p className="text-sm break-words text-destructive dark:text-foreground">{item.note}</p>}
      </div>
    </div>
  );
}

function SignedBy({ label, planned, signature, late = 0 }: {
  label: string; planned: { id: string; name: string }; signature: NonNullable<Shift["handedOver"] | Shift["received"]>; late?: number;
}) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-bold">{signature.name} · <bdi className="tabular-nums">{formatShiftTime(signature.at)}</bdi></dd>
      {signature.employeeId !== planned.id && <dd className="text-sm">بدل {planned.name}</dd>}
      {late > 0 && <dd className="text-sm text-destructive dark:text-foreground">متأخر {late} دقيقة</dd>}
      <dd className="text-xs text-muted-foreground">
        {signature.pinVerified ? "وقّع بالرقم السري" : "من غير رقم سري"}
        {signature.account && <> · من حساب <bdi>{signature.account}</bdi></>}
      </dd>
    </div>
  );
}

/** The signed record, exactly as saved. */
export function ShiftRecord({ shift }: { shift: Shift }) {
  if (!shift.handedOver) {
    return <p className="text-sm text-muted-foreground">{shift.employeeName} مسجّلش تسليم الشيفت ده.</p>;
  }
  const titles = new Map(shift.items.map(item => [item.key, item.title]));
  return (
    <div className="space-y-4">
      <dl className="grid gap-4 sm:grid-cols-2">
        <SignedBy label="سلّم" planned={{ id: shift.employeeId, name: shift.employeeName }} signature={shift.handedOver} late={shift.handedOver.lateMinutes} />
        {shift.received
          ? <SignedBy label="استلم" planned={{ id: shift.receiverId, name: shift.receiverName }} signature={shift.received} />
          : <div><dt className="text-sm text-muted-foreground">استلم</dt><dd className="font-bold">لسه محدش استلم</dd></div>}
      </dl>
      <ul className="grid gap-3 border-t pt-4 sm:grid-cols-2">
        {shift.items.map(item => <li key={item.key}><ItemStatus item={item} /></li>)}
      </ul>
      {shift.notes && <Note title={`ملاحظات ${shift.handedOver.name}`}>{shift.notes}</Note>}
      {shift.received?.findings.length ? (
        <Note title={`${shift.received.name} لقى عند الاستلام`}>
          {shift.received.findings.map(finding => `${titles.get(finding.key)}: ${finding.note}`).join("\n")}
        </Note>
      ) : null}
      {shift.received?.notes && <Note title={`ملاحظات ${shift.received.name}`}>{shift.received.notes}</Note>}
    </div>
  );
}

function Note({ title, children }: { title: string; children: string }) {
  return (
    <div className="rounded-lg bg-muted p-3 text-sm">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 whitespace-pre-wrap break-words">{children}</p>
    </div>
  );
}
