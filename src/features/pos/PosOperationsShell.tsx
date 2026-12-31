import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Settings2,
  ShoppingBasket,
  Users,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { canCreateAppCustomer, canCreateCustomerSubscription, canManageMenuData } from "@/lib/rolePermissions";
import { CreateSubscriptionFormContent } from "@/components/pages/subscriptions/create/CreateSubscriptionFormContent";
import ManualDeductionPage from "@/components/pages/manual-deduction/ManualDeductionPage";
import { CreateUserForm } from "@/components/pages/users/create-user-form";
import { channels as defaultChannels } from "./previewCatalog";
import type { PublishedPosCatalog } from "./catalogApi";
import { PosWorkspace } from "./PosWorkspace";
import { PosInvoiceHistory } from "./PosInvoiceHistory";
import { readAutoPrint, writeAutoPrint } from "./posPrintSettings";

type View = "sale" | "overview" | "orders" | "subscriptions" | "closing" | "settings";

const navigation: {
  id: View;
  label: string;
  icon: typeof ShoppingBasket;
}[] = [
  { id: "sale", label: "البيع", icon: ShoppingBasket },
  { id: "overview", label: "نظرة عامة", icon: LayoutDashboard },
  { id: "orders", label: "سجل المبيعات", icon: ClipboardList },
  { id: "subscriptions", label: "الاشتراكات", icon: Users },
  { id: "closing", label: "التقفيلة اليومية", icon: CalendarClock },
  { id: "settings", label: "الإعدادات", icon: Settings2 },
];

function PageHeader({ title, description, action }: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </header>
  );
}

function PreviewNotice({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/50 px-4 py-3 text-sm leading-6"
    >
      <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div>{children}</div>
    </div>
  );
}

function Metric({ label, value, hint }: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="my-2 text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function EmptyData({ heading, detail }: { heading: string; detail: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 text-center">
      <ClipboardList aria-hidden="true" className="size-8 text-muted-foreground" />
      <p className="font-semibold">{heading}</p>
      <p className="max-w-lg text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

function OverviewView({ catalog, onSale, isTaxInvoice }: {
  catalog: PublishedPosCatalog;
  onSale: () => void;
  isTaxInvoice: boolean;
}) {
  const active = catalog.products.filter((item) => item.active).length;
  const channels = catalog.channels ?? defaultChannels;
  return (
    <section aria-labelledby="pos-overview-title" className="space-y-5">
      <PageHeader
        title="ملخص نقطة البيع"
        description={isTaxInvoice ? "الأصناف المنشورة من منيو الكاشير؛ المبيعات المسجلة تجدها في سجل المبيعات." : "الأصناف المنشورة بيانات فعلية من منيو الكاشير المستقل. بيانات المبيعات لا تظهر قبل ربطها بالسيرفر."}
        action={<Button onClick={onSale} className="min-h-11">ابدأ طلبًا جديدًا</Button>}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="أصناف المنيو" value={String(catalog.products.length)} hint={"النسخة المنشورة " + catalog.revision} />
        <Metric label="الأصناف الظاهرة" value={String(active)} hint="من كتالوج الكاشير فقط" />
        <Metric label="قنوات الأسعار" value={String(channels.length)} hint={channels.map((item) => item.label).join(" · ")} />
        <Metric label="مبيعات اليوم" value="—" hint="يتطلب API مبيعات موثقًا" />
      </div>
      <PreviewNotice>
        {isTaxInvoice ? "هذه الصفحة لا تعرض إحصاءات مالية؛ راجع قائمة الفواتير للمعاملات المسجلة. لا تُحتسب الضريبة من بيانات افتراضية." : "لا توجد معاملات مالية معروضة في هذا الإصدار. لا يتم حساب صافي المبيعات أو النقدية أو الضريبة من بيانات افتراضية."}
      </PreviewNotice>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 font-bold">القنوات</h3>
          <div className="space-y-3">
            {channels.map((channel) => (
              <div className="flex items-center justify-between border-b pb-3 last:border-0 last:pb-0" key={channel.id}>
                <span>{channel.label}</span>
                <span className="text-sm text-muted-foreground">سجل المبيعات غير متصل</span>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 font-bold">آخر النشاطات</h3>
          <EmptyData heading="لم تُحمّل نشاطات الكاشير" detail={isTaxInvoice ? "سجل الفواتير الفعلي متاح في سجل المبيعات؛ هذه البطاقة لا تعرض نشاطًا بعد." : "سيظهر هنا سجل العمليات الفعلي بعد توفير واجهة القراءة من Staging."} />
        </section>
      </div>
    </section>
  );
}

function OrdersView({ onSale, catalog }: { onSale: () => void; catalog: PublishedPosCatalog }) {
  return <PosInvoiceHistory onSale={onSale} catalog={catalog} />;
}

function SubscriptionView({ role }: { role: string | undefined }) {
  const [mode, setMode] = useState<"purchase" | "deduct" | "user">("purchase");
  const canPurchase = canCreateCustomerSubscription(role);
  const canCreateUser = canCreateAppCustomer(role);
  return (
    <section aria-label="اشتراكات نقطة البيع" className="space-y-5">
      <PageHeader
        title="اشتراكات العملاء"
        description="نفس نماذج الاشتراك والخصم اليدوي الموجودة بالداشبورد، ونفس صلاحياتها وواجهات API الرسمية."
        action={<div className="flex flex-wrap gap-2">
          {canCreateUser ? (
            <Button type="button" variant="outline" className="min-h-11"
              onClick={() => setMode("user")}>إنشاء مستخدم سريع</Button>
          ) : (
            <p role="status" className="text-xs text-muted-foreground">
              إنشاء مستخدم يحتاج صلاحية المطعم أو الإدارة حاليًا.
            </p>
          )}
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/subscriptions">كل الاشتراكات</Link>
          </Button>
        </div>}
      />
      <div role="group" aria-label="عملية الاشتراك" className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" variant={mode === "purchase" ? "default" : "outline"}
          aria-pressed={mode === "purchase"} onClick={() => setMode("purchase")}>
          جديد / تجديد / إضافة للرصيد
        </Button>
        <Button type="button" className="min-h-11" variant={mode === "deduct" ? "default" : "outline"}
          aria-pressed={mode === "deduct"} onClick={() => setMode("deduct")}>
          خصم وجبات المشترك
        </Button>
      </div>
      {mode === "deduct" ? (
        <ManualDeductionPage />
      ) : mode === "user" && canCreateUser ? (
        <CreateUserForm />
      ) : canPurchase ? (
        <CreateSubscriptionFormContent />
      ) : (
        <div className="rounded-xl border p-4 text-sm" role="status">
          لا يمكن لهذا الدور إنشاء اشتراك من نقطة البيع بصلاحيات النظام الحالية.
        </div>
      )}
    </section>
  );
}

function ClosingView({ isTaxInvoice }: { isTaxInvoice: boolean }) {
  // G3 uses the current dashboard closing page and its existing
  // draft → submit → approve API; never maintain two cashier closing forms.
  return (
    <section aria-label="التقفيلة اليومية لنقطة البيع" className="space-y-5">
      <PageHeader title="التقفيلة اليومية"
        description="افتح تقفيلة الكاشير الأصلية لمطابقة مبيعات المطعم والتطبيقات والاشتراكات مع السيرفر." />
      <div className="rounded-xl border bg-card p-5">
        <p className="mb-4 text-sm text-muted-foreground">
          {isTaxInvoice ? "التقفيلة الأصلية تحتفظ بنفس الصلاحيات والخطوات، ويحسب السيرفر المتوقع والفرق عند الإرسال." : "صفحة التقفيلة الأصلية تحتفظ بنفس الصلاحيات والخطوات، ويضيف السيرفر لقطة المتوقع والفرق عند الإرسال على Staging. لا تُدخل تقفيلة تجريبية ثانية هنا."}
        </p>
        <Button asChild className="min-h-12">
          <Link to="/daily-closing">فتح تقفيلة اليوم الحالية</Link>
        </Button>
      </div>
    </section>
  );
}

function SettingsView() {
  const [autoPrint, setAutoPrint] = useState(readAutoPrint);
  const [saveFailed, setSaveFailed] = useState(false);
  return (
    <section aria-label="إعدادات نقطة البيع" className="space-y-5">
      <PageHeader title="إعدادات الكاشير" description="إعدادات الجهاز ده فقط. ضوابط المالية مصدرها السيرفر." />
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h3 className="font-bold">الطباعة التلقائية</h3>
            <p className="text-sm text-muted-foreground">تفتح نافذة الطباعة لوحدها بعد ما الفاتورة تتصدر من السيرفر. بتتحفظ على الجهاز ده بس.</p>
          </div>
          <label className="flex min-h-12 items-center gap-2">
            <input type="checkbox" checked={autoPrint} aria-label="الطباعة التلقائية"
              className="size-5 accent-primary"
              onChange={(event) => {
                const next = event.target.checked;
                const saved = writeAutoPrint(next);
                setSaveFailed(!saved);
                if (saved) setAutoPrint(next);
              }} />
            <span className="text-sm">{autoPrint ? "مفعّلة" : "متوقفة"}</span>
          </label>
        </div>
        {saveFailed && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            المتصفح منع حفظ الإعداد. افتح الكاشير من نافذة عادية (مش خاصة) وجرب تاني.
          </p>
        )}
        <p className="mt-4 text-sm text-muted-foreground">
          D-089: لا يوجد سقف خصم للكاشير حاليًا. ضوابط الخصم مصدرها السيرفر فقط،
          ولا توجد إعدادات محلية لتغييرها.
        </p>
      </div>
    </section>
  );
}

export function PosOperationsShell({ catalog, documentType }: { catalog: PublishedPosCatalog; documentType?: string }) {
  const isTaxInvoice = documentType === "SIMPLIFIED_TAX_INVOICE";
  const [view, setView] = useState<View>("sale");
  const { user } = useAuth();
  const canEditPosMenu = canManageMenuData(user?.role);

  // One navigation control for every POS view: sales always occupies the
  // whole working area, rather than spending a second row on tab buttons.
  const navigationMenu = (
    <nav aria-label="أقسام نقطة البيع" className="flex shrink-0 items-center gap-2">
      {view !== "orders" && (
        <Button type="button" variant="outline" aria-label="سجل المبيعات" title="سجل المبيعات"
          className="min-h-12 min-w-12 gap-2" onClick={() => setView("orders")}>
          <ClipboardList aria-hidden="true" className="size-5" />
          <span className="hidden lg:inline">سجل المبيعات</span>
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" aria-label="أقسام نقطة البيع"
            className="min-h-12 gap-2">
            <Menu aria-hidden="true" className="size-5" />
            <span className="hidden sm:inline">الأقسام</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56 text-right">
          {navigation.map(({ id, label, icon: Icon }) => (
            <DropdownMenuItem
              key={id}
              className="min-h-12 gap-3"
              onSelect={() => setView(id)}
              aria-current={view === id ? "page" : undefined}
            >
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem asChild className="min-h-12 gap-3">
            <Link to="/operations" search={{ tab: undefined }}>
              <Activity aria-hidden="true" className="size-5" />
              لوحة العمليات الحالية
            </Link>
          </DropdownMenuItem>
          {canEditPosMenu && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className="min-h-12 gap-3">
                <Link to="/pos/menu">
                  <BookOpen aria-hidden="true" className="size-5" />
                  منيو الكاشير والأسعار
                </Link>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </nav>
  );

  return (
    <div className={view === "sale" ? "flex h-full min-h-0 flex-col overflow-hidden" : "h-full min-h-0 min-w-0 overflow-y-auto px-3 pb-6 sm:px-5"} dir="rtl">
      {view !== "sale" && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3">
          <h1 className="text-base font-bold">بيسك دايت — نقطة البيع</h1>
          {navigationMenu}
        </div>
      )}
      {view === "sale" && (
        <PosWorkspace
          key={user?.id ?? "anonymous-preview"}
          catalog={catalog}
          documentType={documentType}
          operatorId={user?.id}
          operatorName={user?.name?.trim() || user?.email?.split("@")[0] || "موظف"}
          navigation={navigationMenu}
        />
      )}
      {view === "overview" && <OverviewView catalog={catalog} isTaxInvoice={isTaxInvoice} onSale={() => setView("sale")} />}
      {view === "orders" && <OrdersView catalog={catalog} onSale={() => setView("sale")} />}
      {view === "subscriptions" && <SubscriptionView role={user?.role} />}
      {view === "closing" && <ClosingView isTaxInvoice={isTaxInvoice} />}
      {view === "settings" && <SettingsView />}
    </div>
  );
}
