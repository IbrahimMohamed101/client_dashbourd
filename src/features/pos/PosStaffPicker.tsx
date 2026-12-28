import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { fetchStaffForCashier, staffErrorMessage, staffMealAvailable, staffMealStatus, type StaffPick } from "./staffApi";

/** Always loads fresh: a meal taken on another till must show here. */
export function PosStaffPicker({ onClose, onPick }: {
  onClose: () => void; onPick: (member: StaffPick) => void;
}) {
  const [members, setMembers] = useState<StaffPick[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchStaffForCashier()
      .then(data => { if (active) { setMembers(data.members); setFailed(null); } })
      .catch(cause => { if (active) setFailed(staffErrorMessage(cause)); });
    return () => { active = false; };
  }, [attempt]);
  const term = search.trim();
  const shown = (members ?? []).filter(member => !term || member.name.includes(term) || member.code === term);
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent dir="rtl" className="flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden text-right">
        <DialogHeader>
          <DialogTitle>اختار الموظف</DialogTitle>
          <DialogDescription>الخصم ووجبة اليوم بيتحسبوا لوحدهم حسب ملف الموظف.</DialogDescription>
        </DialogHeader>
        <Input type="search" aria-label="ابحث باسم الموظف أو الكود" placeholder="الاسم أو الكود"
          className="h-12 shrink-0" value={search} onChange={event => setSearch(event.target.value)} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {failed ? (
            <div className="grid gap-3 py-6 text-center">
              <p role="alert" className="text-sm text-destructive">{failed}</p>
              <Button type="button" variant="outline" className="mx-auto min-h-12"
                onClick={() => { setFailed(null); setAttempt(count => count + 1); }}>جرّب تاني</Button>
            </div>
          ) : members === null ? (
            <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" /> جاري تحميل الموظفين…
            </p>
          ) : shown.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">
              {members.length ? "مفيش موظف بالاسم أو الكود ده." : "مفيش موظفين متسجلين. المدير يضيفهم من صفحة «موظفو المطعم»."}
            </p>
          ) : (
            <ul className="grid gap-2">
              {shown.map(member => (
                <li key={member.id}>
                  <Button type="button" variant="outline" disabled={member.selfService}
                    className="h-auto min-h-16 w-full justify-between gap-3 px-4 py-2 text-right whitespace-normal"
                    onClick={() => onPick(member)}>
                    <span className="min-w-0">
                      <span className="block text-base font-bold break-words">{member.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        كود {member.code}{member.jobTitle ? ` · ${member.jobTitle}` : ""} · خصم {member.discountPercent}%
                      </span>
                    </span>
                    <span className={"shrink-0 text-xs " + (!member.selfService && staffMealAvailable(member)
                      ? "font-bold text-primary" : "text-muted-foreground")}>
                      {member.selfService ? "ده حسابك؛ المدير يسجلها" : staffMealStatus(member)}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
