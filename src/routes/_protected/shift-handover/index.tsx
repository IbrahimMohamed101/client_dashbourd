import { createFileRoute } from "@tanstack/react-router";
import { ShiftHandoverPage } from "@/features/shift-handover/ShiftHandoverPage";

export const Route = createFileRoute("/_protected/shift-handover/")({ component: ShiftHandoverPage });
