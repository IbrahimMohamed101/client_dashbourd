// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HandOverForm } from "./HandOverForm";
import { ReceiveForm } from "./ReceiveForm";
import * as shiftApi from "./shiftHandoverApi";
import type { CurrentShifts, Shift } from "./shiftHandoverApi";

vi.mock("./shiftHandoverApi", async original => ({
  ...await original<typeof shiftApi>(), handOverShift: vi.fn(), receiveShift: vi.fn() }));

const checklist = [
  { key: "expiry", title: "إكسباير الثلاجات", description: "راجع التواريخ" },
  { key: "cleaning", title: "نظافة المطعم", description: "الشكل العام" },
];
const shift: Shift = {
  id: "2026-03-10:morning", shiftDate: "2026-03-10", shiftId: "morning", state: "due", items: [], notes: "", handedOver: null, received: null,
  startsAt: "2026-03-10T06:00:00Z", opensAt: "2026-03-10T14:00:00Z", endsAt: "2026-03-10T15:00:00Z",
};
const handedOver: Shift = { ...shift, state: "awaiting",
  items: checklist.map(({ key, title }) => ({ key, title, status: "ok", note: "" })),
  handedOver: { employeeId: "ahmed", name: "أحمد", at: "2026-03-10T14:30:00Z", pinVerified: true, lateMinutes: 0 } };
const current: CurrentShifts = {
  configured: true, shiftDate: "2026-03-10", checklist, notesField: { title: "ملاحظات التسليم", description: "أي متابعة" },
  employees: [{ id: "ahmed", name: "أحمد", hasPin: true }, { id: "omar", name: "عمر", hasPin: false }],
  shifts: [],
};
const show = (node: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
const choose = (title: string, label: string) =>
  userEvent.click(within(screen.getByRole("group", { name: title })).getByLabelText(label));
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => { localStorage.clear(); vi.mocked(shiftApi.handOverShift).mockReset(); vi.mocked(shiftApi.receiveShift).mockReset(); });
afterEach(cleanup);

describe("handing over", () => {
  it("does not send a half-reviewed list, an unexplained problem or a missing PIN", async () => {
    show(<HandOverForm shift={shift} current={current} />);
    const submit = button("سلّم الشيفت");
    await choose("إكسباير الثلاجات", "تمام");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("نظافة المطعم");
    await choose("نظافة المطعم", "فيه مشكلة");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("اكتب المشكلة");
    await userEvent.type(screen.getByLabelText("إيه المشكلة؟"), "الأرض مبلولة");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("اختار اسمك");
    await userEvent.click(screen.getByRole("radio", { name: "أحمد" }));
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("رقمك السري");
    expect(shiftApi.handOverShift).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("رقمك السري"), "12a34");
    await userEvent.click(submit);
    await waitFor(() => expect(shiftApi.handOverShift).toHaveBeenCalledWith(shift, { employeeId: "ahmed", pin: "1234", notes: "",
      items: [{ key: "expiry", status: "ok", note: "" }, { key: "cleaning", status: "issue", note: "الأرض مبلولة" }] }));
  });

  it("keeps the review after a refresh", async () => {
    const first = show(<HandOverForm shift={shift} current={current} />);
    await choose("إكسباير الثلاجات", "تمام");
    first.unmount();
    show(<HandOverForm shift={shift} current={current} />);
    expect(screen.getByText("1 من 2")).toBeInTheDocument();
  });

  it("shows the server's refusal and clears the PIN", async () => {
    vi.mocked(shiftApi.handOverShift).mockRejectedValue({ response: { status: 422, data: { error: { code: "SHIFT_PIN_WRONG", message: "الرقم السري غلط." } } } });
    show(<HandOverForm shift={shift} current={current} />);
    await choose("إكسباير الثلاجات", "تمام");
    await choose("نظافة المطعم", "تمام");
    await userEvent.click(screen.getByRole("radio", { name: "أحمد" }));
    await userEvent.type(screen.getByLabelText("رقمك السري"), "9999");
    await userEvent.click(button("سلّم الشيفت"));
    expect(await screen.findByText("الرقم السري غلط.")).toBeInTheDocument();
    expect(screen.getByLabelText("رقمك السري")).toHaveValue("");
  });
});

describe("receiving", () => {
  it("never offers the sender as the receiver, and sends what was found", async () => {
    show(<ReceiveForm shift={handedOver} current={current} />);
    expect(screen.queryByRole("radio", { name: "أحمد" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "عمر" })).not.toBeChecked();
    await userEvent.click(button("لقيت مشكلة في نظافة المطعم"));
    await userEvent.click(button("استلمت الشيفت"));
    expect(screen.getByRole("alert")).toHaveTextContent("نظافة المطعم");
    expect(shiftApi.receiveShift).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("لقيت إيه؟"), "الميكروويف");
    await userEvent.click(button("استلمت الشيفت"));
    expect(screen.getByRole("alert")).toHaveTextContent("اختار اسمك");
    await userEvent.click(screen.getByRole("radio", { name: "عمر" }));
    await userEvent.click(button("استلمت الشيفت"));
    await waitFor(() => expect(shiftApi.receiveShift).toHaveBeenCalledWith(handedOver, { employeeId: "omar", pin: undefined, notes: "",
      findings: [{ key: "cleaning", note: "الميكروويف" }] }));
  });
});
