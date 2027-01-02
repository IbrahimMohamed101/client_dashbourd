import * as React from "react";
void React;

import {
  Bell,
  BookOpen,
  Boxes,
  CalendarClock,
  CalendarPlus,
  ChartNoAxesCombined,
  ChefHat,
  CircleHelpIcon,
  Clock,
  CreditCard,
  History,
  LayoutDashboardIcon,
  MapPin,
  MinusCircle,
  PlusSquare,
  ReceiptText,
  Settings2Icon,
  ShieldCheck,
  ShieldUser,
  Sparkles,
  Ticket,
  Truck,
  Users,
  ContactRound,
  ClipboardList,
  ClipboardCheck,
  Utensils,
} from "lucide-react";

export const NavLinksData = {
  navMain: [
    {
      title: "لوحة التحكم",
      url: "/dashboard",
      icon: <LayoutDashboardIcon />,
    },
    {
      title: "نقطة البيع",
      url: "/pos",
      icon: <ReceiptText />,
    },
    {
      title: "سجل المبيعات",
      url: "/pos/sales",
      icon: <History />,
    },
    {
      title: "منيو الكاشير",
      url: "/pos/menu",
      icon: <BookOpen />,
    },
    {
      title: "المدفوعات",
      url: "/payments",
      icon: <CreditCard />,
    },
    {
      title: "تقفيلة الكاشير",
      url: "/daily-closing",
      icon: <ClipboardCheck />,
    },
    {
      title: "تسليم الشيفت",
      url: "/shift-handover",
      icon: <CalendarClock />,
    },
    {
      title: "موظفو المطعم",
      url: "/restaurant-staff",
      icon: <Utensils />,
    },
    {
      title: "المحاسبة",
      url: "/accounting",
      icon: <ChartNoAxesCombined />,
    },
    {
      title: "طلبات الاشتراك من الموقع",
      url: "/landing-leads",
      icon: <ClipboardList />,
    },
    {
      title: "مراجعة خصم الوجبات",
      url: "/subscription-audit",
      icon: <ShieldCheck />,
    },
    {
      title: "أكواد الخصم",
      url: "/promo-codes",
      icon: <Ticket />,
    },
    {
      title: "الإضافات",
      url: "/addons",
      icon: <PlusSquare />,
    },
    {
      title: "الباقات",
      url: "/packages",
      icon: <Boxes />,
    },
    {
      title: "الاشتراكات",
      url: "/subscriptions",
      icon: <CalendarPlus />,
    },
    {
      title: "لوحة العمليات",
      url: "/operations",
      icon: <ChefHat />,
    },
    {
      title: "خصم يدوي",
      url: "/manual-deduction",
      icon: <MinusCircle />,
    },
    {
      title: "المنيو",
      url: "/menu",
      icon: <BookOpen />,
    },
    {
      title: "وجبات بريميوم",
      url: "/premium-meals",
      icon: <Sparkles />,
    },
    {
      title: "التوصيل",
      url: "/delivery",
      icon: <Truck />,
    },
    {
      title: "مناطق التوصيل",
      url: "/zones",
      icon: <MapPin />,
    },
    {
      title: "عملاء التطبيق",
      url: "/users",
      icon: <Users />,
    },
    {
      title: "العملاء والتجديدات",
      url: "/customer-management",
      icon: <ContactRound />,
    },
    {
      title: "تقارير التجديد",
      url: "/retention-reports",
      icon: <ClipboardList />,
    },
    {
      title: "مستخدمو لوحة التحكم",
      url: "/dashboard-users",
      icon: <ShieldUser />,
    },
  ],
  navSecondary: [
    {
      title: "الإعدادات",
      url: "/settings",
      icon: <Settings2Icon />,
    },
    {
      title: "ساعات العمل",
      url: "/restaurant-hours",
      icon: <Clock />,
    },
    {
      title: "فروع الاستلام",
      url: "/pickup-branches",
      icon: <MapPin />,
    },
    {
      title: "الإشعارات",
      url: "/notifications",
      icon: <Bell />,
    },
    {
      title: "المساعدة",
      url: "#",
      icon: <CircleHelpIcon />,
    },
  ],
};
