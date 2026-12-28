import { createFileRoute } from "@tanstack/react-router";
import { StaffManagementPage } from "@/features/pos/StaffManagementPage";

export const Route = createFileRoute("/_protected/restaurant-staff/")({ component: StaffManagementPage });
