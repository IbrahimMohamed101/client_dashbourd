import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  useSkipSubscriptionDayMutation,
  useUnskipSubscriptionDayMutation,
} from "@/hooks/useSubscriptionsQuery";
import { ToastMessage } from "@/components/global/ToastMessage";
import { getApiErrorMessage } from "@/lib/apiErrors";
import { buildSkipDates } from "@/lib/subscriptionSkipDates";

interface SkipDayModalProps {
  subscriptionId: string;
  isOpen: boolean;
  onClose: () => void;
}

const MAX_DAYS = 31;

const tomorrowKsa = () => {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  now.setUTCDate(now.getUTCDate() + 1);
  return now.toISOString().split("T")[0];
};

export function SkipDayModal({ subscriptionId, isOpen, onClose }: SkipDayModalProps) {
  const [startDate, setStartDate] = useState(tomorrowKsa);
  const [days, setDays] = useState(1);
  const skip = useSkipSubscriptionDayMutation();
  const unskip = useUnskipSubscriptionDayMutation();
  const [isRunning, setIsRunning] = useState(false);

  const dates = buildSkipDates(startDate, days);
  const isValid = dates.length > 0 && days <= MAX_DAYS;

  const run = async (action: "skip" | "unskip") => {
    if (!isValid) {
      ToastMessage(`اختر تاريخ البدء وعدد أيام من 1 إلى ${MAX_DAYS}`, "error");
      return;
    }
    const mutation = action === "skip" ? skip : unskip;
    const failures: string[] = [];
    let succeeded = 0;

    setIsRunning(true);
    try {
      // One request per day, in order: each day is validated by the server on its own.
      for (const date of dates) {
        try {
          await mutation.mutateAsync({ id: subscriptionId, date });
          succeeded += 1;
        } catch (error) {
          console.error(error);
          failures.push(`${date}: ${getApiErrorMessage(error) || "خطأ غير معروف"}`);
        }
      }
    } finally {
      setIsRunning(false);
    }

    const verb = action === "skip" ? "تخطي" : "إلغاء تخطي";
    if (succeeded > 0) {
      ToastMessage(
        action === "skip"
          ? `تم تخطي ${succeeded} يوم وتمديد الاشتراك بنفس العدد بدون إضافة وجبات`
          : `تم إلغاء تخطي ${succeeded} يوم`,
        "success"
      );
    }
    if (failures.length > 0) {
      ToastMessage(`تعذر ${verb} ${failures.length} يوم:\n${failures.join("\n")}`, "error");
    } else {
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isRunning && onClose()}>
      <DialogContent className="sm:max-w-106.25">
        <DialogHeader>
          <DialogTitle>تخطي أيام</DialogTitle>
          <DialogDescription>
            اختر تاريخ البدء وعدد الأيام. الأيام المتخطاة لا تُخصم وجباتها، ويُمدد
            تاريخ انتهاء الاشتراك بنفس عدد الأيام بدون إضافة وجبات (حسب حد أيام
            التخطي في الباقة).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="skipStartDate">تاريخ البدء</Label>
            <Input
              id="skipStartDate"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="skipDays">عدد الأيام</Label>
            <Input
              id="skipDays"
              type="number"
              min={1}
              max={MAX_DAYS}
              value={Number.isFinite(days) ? days : ""}
              onChange={(event) => setDays(event.target.valueAsNumber)}
            />
          </div>
          {isValid && (
            <p className="text-sm text-muted-foreground">
              الأيام: {dates.join("، ")}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={isRunning}>
            إغلاق
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => run("unskip")}
            disabled={isRunning || !isValid}
          >
            إلغاء التخطي
          </Button>
          <Button type="button" onClick={() => run("skip")} disabled={isRunning || !isValid}>
            {isRunning ? "جاري الحفظ..." : "تأكيد التخطي"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
