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

interface SkipDayModalProps {
  subscriptionId: string;
  isOpen: boolean;
  onClose: () => void;
}

const tomorrowKsa = () => {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  now.setUTCDate(now.getUTCDate() + 1);
  return now.toISOString().split("T")[0];
};

export function SkipDayModal({ subscriptionId, isOpen, onClose }: SkipDayModalProps) {
  const [date, setDate] = useState(tomorrowKsa);
  const skip = useSkipSubscriptionDayMutation();
  const unskip = useUnskipSubscriptionDayMutation();
  const isPending = skip.isPending || unskip.isPending;

  const run = async (action: "skip" | "unskip") => {
    if (!date) {
      ToastMessage("اختر التاريخ أولاً", "error");
      return;
    }
    try {
      const mutation = action === "skip" ? skip : unskip;
      await mutation.mutateAsync({ id: subscriptionId, date });
      ToastMessage(
        action === "skip"
          ? "تم تخطي اليوم وتمديد الاشتراك يوماً بدون إضافة وجبات"
          : "تم إلغاء تخطي اليوم",
        "success"
      );
      onClose();
    } catch (error) {
      console.error(error);
      ToastMessage(getApiErrorMessage(error) || "حدث خطأ أثناء تنفيذ العملية", "error");
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-106.25">
        <DialogHeader>
          <DialogTitle>تخطي يوم</DialogTitle>
          <DialogDescription>
            اختر يوماً قادماً. اليوم المتخطى لا تُخصم وجباته، ويُمدد تاريخ انتهاء
            الاشتراك يوماً واحداً بدون إضافة وجبات (حسب حد أيام التخطي في الباقة).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="skipDate">التاريخ</Label>
          <Input
            id="skipDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <DialogFooter className="gap-2 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            إغلاق
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => run("unskip")}
            disabled={isPending}
          >
            إلغاء التخطي
          </Button>
          <Button type="button" onClick={() => run("skip")} disabled={isPending}>
            {isPending ? "جاري الحفظ..." : "تأكيد التخطي"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
