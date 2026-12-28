import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { saveStaffMember, staffErrorMessage, type StaffMember } from "./staffApi";

function wholeNumber(value: string, max: number) {
  const trimmed = value.trim();
  return /^\d{1,3}$/.test(trimmed) && Number(trimmed) <= max ? Number(trimmed) : null;
}

export function StaffMemberForm({ member, logins, onClose, onSaved }: {
  member?: StaffMember; logins: { id: string; label: string }[];
  onClose: () => void; onSaved: (saved: StaffMember) => void;
}) {
  const [name, setName] = useState(member?.name ?? "");
  const [jobTitle, setJobTitle] = useState(member?.jobTitle ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [discount, setDiscount] = useState(String(member?.discountPercent ?? 50));
  const [meals, setMeals] = useState(String(member?.mealsPerDay ?? 1));
  const [login, setLogin] = useState(member?.dashboardUserId ?? "");
  const [isActive, setIsActive] = useState(member?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const discountPercent = wholeNumber(discount, 100);
  const mealsPerDay = wholeNumber(meals, 3);
  const valid = name.trim().length >= 2 && discountPercent !== null && mealsPerDay !== null;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      onSaved(await saveStaffMember({ name: name.trim(), jobTitle: jobTitle.trim() || null,
        phone: phone.trim() || null, discountPercent: discountPercent!, mealsPerDay: mealsPerDay!,
        dashboardUserId: login || null, isActive }, member?.id));
    } catch (cause) {
      setFailed(staffErrorMessage(cause));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent dir="rtl" className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden text-right">
        <DialogHeader>
          <DialogTitle>{member ? `تعديل ${member.name}` : "إضافة موظف"}</DialogTitle>
          <DialogDescription>
            {member ? "التعديل بيمشي على الفواتير الجاية بس، القديمة مبتتغيرش." : "هيظهر في الكاشير أول ما تحفظ."}
          </DialogDescription>
        </DialogHeader>
        <form id="staff-member-form" className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-1"
          onSubmit={event => { event.preventDefault(); void save(); }}>
          <div className="grid gap-1.5">
            <Label htmlFor="staff-name">الاسم</Label>
            <Input id="staff-name" autoFocus required maxLength={80} className="h-12" value={name}
              onChange={event => setName(event.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="staff-job">الوظيفة (اختياري)</Label>
              <Input id="staff-job" maxLength={60} className="h-12" value={jobTitle}
                onChange={event => setJobTitle(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-phone">الجوال (اختياري)</Label>
              <Input id="staff-phone" type="tel" dir="ltr" maxLength={20} className="h-12 text-right" value={phone}
                onChange={event => setPhone(event.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-discount">الخصم %</Label>
              <Input id="staff-discount" inputMode="numeric" dir="ltr" className="h-12 text-right" value={discount}
                aria-invalid={discountPercent === null} onChange={event => setDiscount(event.target.value)} />
              {discountPercent === null && <p role="alert" className="text-xs text-destructive">رقم صحيح من 0 إلى 100.</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-meals">وجبات مجانية في اليوم</Label>
              <Input id="staff-meals" inputMode="numeric" dir="ltr" className="h-12 text-right" value={meals}
                aria-invalid={mealsPerDay === null} onChange={event => setMeals(event.target.value)} />
              {mealsPerDay === null && <p role="alert" className="text-xs text-destructive">رقم من 0 إلى 3.</p>}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="staff-login">حساب الكاشير بتاعه (لو عنده)</Label>
            <select id="staff-login" className="h-12 rounded-md border bg-background px-3 text-sm" value={login}
              onChange={event => setLogin(event.target.value)}>
              <option value="">ملوش حساب</option>
              {logins.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <p className="text-xs text-muted-foreground">لو ربطته، مش هيقدر يسجل لنفسه وجبة أو خصم.</p>
          </div>
          <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border px-3">
            <Label htmlFor="staff-active">شغال معانا ويظهر في الكاشير</Label>
            <Switch id="staff-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </form>
        {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="min-h-12" disabled={busy} onClick={onClose}>إلغاء</Button>
          <Button type="submit" form="staff-member-form" className="min-h-12 gap-2" disabled={!valid || busy}>
            {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
            {member ? "حفظ التعديل" : "إضافة الموظف"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
