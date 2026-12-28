import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, ReceiptText, UserRound } from "lucide-react";
import { ToastMessage } from "@/components/global/ToastMessage";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { getCurrentKSAMonth } from "@/utils/ksaDate";
import { formatPreviewAmount } from "./previewCatalog";
import { StaffMemberForm } from "./StaffMemberForm";
import {
  fetchStaffManagement, fetchStaffReport, fetchStaffStatement, formatStaffTime, staffErrorMessage, staffKey,
  type StaffMember, type StaffReportRow, type StaffTotals,
} from "./staffApi";

const METHODS: Record<string, string> = { cash: "كاش", network: "شبكة", split: "كاش + شبكة" };
const formatDay = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", {
  weekday: "long", day: "numeric", month: "long" });

function Totals({ totals }: { totals: StaffTotals }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ["وجبات مجانية", String(totals.mealCount), `قيمتها بالمنيو ${formatPreviewAmount(totals.mealValueHalalas)}`],
        ["الخصم اللي أخدوه", formatPreviewAmount(totals.discountHalalas), "غير الوجبات المجانية"],
        ["دفعوا فعلًا", formatPreviewAmount(totals.paidHalalas), "بعد المرتجعات"],
        ["عدد الفواتير", String(totals.invoiceCount), "شراء ووجبات"],
      ] as const).map(([label, value, hint]) => (
        <div key={label} className="rounded-xl border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-xl font-bold tabular-nums"><bdi>{value}</bdi></dd>
          <dd className="text-xs text-muted-foreground">{hint}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatementDialog({ row, month, onClose }: { row: StaffReportRow; month: string; onClose: () => void }) {
  const statement = useQuery({
    queryKey: [...staffKey, "statement", row.id, month], queryFn: () => fetchStaffStatement(row.id, month),
  });
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent dir="rtl" className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-3xl flex-col overflow-hidden text-right sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>كشف {row.name}</DialogTitle>
          <DialogDescription>شهر <bdi>{month}</bdi> — كل اللي أخده ودفعه من الكاشير.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {statement.isPending ? <p role="status" className="py-8 text-center text-muted-foreground">جاري تحميل الكشف…</p>
            : statement.isError ? (
              <div className="grid gap-3 py-8 text-center">
                <p role="alert" className="text-destructive">{staffErrorMessage(statement.error)}</p>
                <Button type="button" variant="outline" className="mx-auto min-h-12" onClick={() => void statement.refetch()}>جرّب تاني</Button>
              </div>
            ) : (
              <>
                <Totals totals={statement.data.totals} />
                {statement.data.entries.length === 0
                  ? <p role="status" className="py-8 text-center text-muted-foreground">مفيش وجبات أو مشتريات في الشهر ده.</p>
                  : <ol className="space-y-3">
                    {statement.data.entries.map(entry => (
                      <li key={entry.invoiceId} className="rounded-xl border p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-bold">{formatDay(entry.businessDate)} · <bdi>{formatStaffTime(entry.issuedAt)}</bdi></p>
                          <p className="font-bold tabular-nums">
                            {entry.paidHalalas === 0 ? "مدفعش حاجة" : <>دفع <bdi>{formatPreviewAmount(entry.paidHalalas)}</bdi>{entry.method ? ` · ${METHODS[entry.method] ?? entry.method}` : ""}</>}
                          </p>
                        </div>
                        <ul className="mt-2 space-y-1 text-sm">
                          {entry.lines.map(line => (
                            <li key={line.id} className="flex flex-wrap justify-between gap-2">
                              <span>{line.parentLineId ? "+ " : ""}{line.quantity}× {line.name} · {line.variantLabel}
                                {line.returnedQuantity > 0 && <b className="ms-1 text-destructive">{line.returnedQuantity < line.quantity ? `(رجّع ${line.returnedQuantity})` : "(مرتجع)"}</b>}
                              </span>
                              <span className="tabular-nums">{line.freeMeal ? <b className="text-primary">وجبة مجانية</b>
                                : <bdi>{formatPreviewAmount(line.paidHalalas)}</bdi>}
                              {line.beforeDiscountHalalas > line.paidHalalas && <del className="ms-2 text-xs text-muted-foreground"><bdi>{formatPreviewAmount(line.beforeDiscountHalalas)}</bdi></del>}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs text-muted-foreground">
                          فاتورة <bdi>{entry.number}</bdi> · خصم {entry.discountPercent}%{entry.cashier ? <> · سجّلها <bdi>{entry.cashier}</bdi></> : null}
                        </p>
                      </li>
                    ))}
                  </ol>}
              </>
            )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function StaffManagementPage() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(getCurrentKSAMonth);
  const [editing, setEditing] = useState<StaffMember | "new" | null>(null);
  const [statement, setStatement] = useState<StaffReportRow | null>(null);
  const management = useQuery({ queryKey: [...staffKey, "manage"], queryFn: fetchStaffManagement });
  const report = useQuery({ queryKey: [...staffKey, "report", month], queryFn: () => fetchStaffReport(month) });
  const failed = management.error ?? report.error;
  const profiles = new Map((management.data?.members ?? []).map(member => [member.id, member]));
  // Stopped members with nothing this month still need a way back to active.
  const listed = new Set((report.data?.members ?? []).map(row => row.id));
  const rows: StaffReportRow[] = [...(report.data?.members ?? []),
    ...(management.data?.members ?? []).filter(member => !listed.has(member.id)).map(member => ({
      ...member, invoiceCount: 0, paidHalalas: 0, discountHalalas: 0, mealCount: 0, mealValueHalalas: 0 }))];
  return (
    <main dir="rtl" className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">موظفو المطعم</h1>
          <p className="mt-1 text-sm text-muted-foreground">وجبة اليوم المجانية وخصم الموظفين، ومين أخد إيه ودفع كام.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="staff-month">الشهر</Label>
            <Input id="staff-month" type="month" className="h-12" value={month} max={getCurrentKSAMonth()}
              onChange={event => { if (event.target.value) setMonth(event.target.value); }} />
          </div>
          <Button type="button" className="min-h-12 gap-2" disabled={!management.data} onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-4" /> إضافة موظف
          </Button>
        </div>
      </header>
      {failed ? (
        <div className="grid gap-3 rounded-xl border p-6 text-center">
          <p role="alert" className="text-destructive">{staffErrorMessage(failed)}</p>
          <Button type="button" variant="outline" className="mx-auto min-h-12"
            onClick={() => void queryClient.invalidateQueries({ queryKey: staffKey })}>جرّب تاني</Button>
        </div>
      ) : management.isPending || !report.data ? (
        <p role="status" className="py-16 text-center text-muted-foreground">جاري تحميل الموظفين…</p>
      ) : rows.length === 0 ? (
        <EmptyState icon={UserRound} title="لسه مفيش موظفين" description="دوس «إضافة موظف»، وهيظهر اسمه في الكاشير على طول." />
      ) : (
        <>
          <Totals totals={report.data.totals} />
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table aria-label="ملخص الموظفين" className="w-full min-w-[42rem] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground"><tr>
                {["الموظف", "الوجبات المجانية", "الخصم", "دفع", "الفواتير", ""].map((title, index) =>
                  <th key={index} scope="col" className="px-4 py-3 text-start font-medium">{title || <span className="sr-only">إجراءات</span>}</th>)}
              </tr></thead>
              <tbody>{rows.map(row => {
                const profile = profiles.get(row.id);
                return (
                  <tr key={row.id} className={"border-t tabular-nums " + (row.isActive ? "" : "text-muted-foreground")}>
                    <th scope="row" className="px-4 py-3 text-start">
                      <span className="block font-bold">{row.name}{row.isActive ? "" : " (موقوف)"}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        كود {row.code}{row.jobTitle ? ` · ${row.jobTitle}` : ""}{profile ? ` · خصم ${profile.discountPercent}%` : ""}
                      </span>
                    </th>
                    <td className="px-4 py-3">{row.mealCount}{row.mealCount > 0 && <span className="block text-xs text-muted-foreground"><bdi>{formatPreviewAmount(row.mealValueHalalas)}</bdi></span>}</td>
                    <td className="px-4 py-3"><bdi>{formatPreviewAmount(row.discountHalalas)}</bdi></td>
                    <td className="px-4 py-3 font-bold"><bdi>{formatPreviewAmount(row.paidHalalas)}</bdi></td>
                    <td className="px-4 py-3">{row.invoiceCount}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" className="min-h-11 gap-2" aria-label={`كشف ${row.name}`}
                          onClick={() => setStatement(row)}><ReceiptText aria-hidden="true" className="size-4" /> الكشف</Button>
                        <Button type="button" variant="ghost" size="icon" className="size-11" disabled={!profile}
                          aria-label={`تعديل ${row.name}`} title="تعديل"
                          onClick={() => { if (profile) setEditing(profile); }}><Pencil aria-hidden="true" className="size-4" /></Button>
                      </div>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
      {editing && <StaffMemberForm member={editing === "new" ? undefined : editing}
        logins={management.data?.logins ?? []} onClose={() => setEditing(null)}
        onSaved={saved => {
          setEditing(null);
          ToastMessage(`اتحفظ ملف ${saved.name}.`, "success");
          void queryClient.invalidateQueries({ queryKey: staffKey });
        }} />}
      {statement && <StatementDialog row={statement} month={month} onClose={() => setStatement(null)} />}
    </main>
  );
}
