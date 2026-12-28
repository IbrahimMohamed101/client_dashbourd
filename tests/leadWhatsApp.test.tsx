// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ data: {} as unknown }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: state.data, refetch: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));
import { LandingLeadsPage } from "../src/features/landing-leads/LandingLeadsPage";
import { firstName, leadMessage, leadWhatsAppLink, type WhatsAppLead } from "../src/features/landing-leads/leadWhatsApp";

const lead: WhatsAppLead = { name: "أحمد محمد", phone: "+966500000000", status: "new", daysCount: 26, grams: 150,
  mealsPerDay: 2, planSelectionStatus: "selected", content: "calculator|offer15", fulfillmentMethod: "delivery" };
const noPlan = { ...lead, planSelectionStatus: "unselected" as const, daysCount: null, grams: null, mealsPerDay: null };
beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("repeats the customer's own plan and offer and ends with one question", () => {
  expect(leadMessage(lead, "سارة").text).toBe(["هلا أحمد 👋", "معك سارة من بيسك دايت، وصلنا طلبك 💚",
    "اخترت: 26 يوم، 150 جرام، وجبتين يوميًا، توصيل.",
    "وسجلت لخصم الموقع 15% على قيمة الباقة، نراجعه معك ونعطيك السعر النهائي.", "متى حاب تبدأ؟"].join("\n"));
});
it("mentions the discount only to someone who registered for it", () => {
  for (const base of [lead, noPlan]) {
    expect(leadMessage(base).text).toContain("15%");
    expect(leadMessage({ ...base, content: "header" }).text).not.toContain("15%");
  }
});
it("asks how many meals when no plan was chosen, without inventing one", () => {
  const { kind, text } = leadMessage(noPlan);
  expect(kind).toBe("help");
  expect(text).toContain("كم وجبة تحتاج باليوم؟");
  expect(text).not.toMatch(/null|جرام|undefined/);
});
it("follows up after first contact and never sells to a subscriber or someone who declined", () => {
  expect(leadMessage({ ...lead, status: "contacted" }).kind).toBe("followup");
  for (const done of [{ ...lead, status: "converted" }, { ...lead, status: "not_interested" },
    { ...lead, verifiedSubscription: { status: "active" } }]) {
    expect(leadMessage(done).text).toBe("هلا أحمد 👋\nمعك فريق بيسك دايت.");
  }
});
it("greets by a usable first name or by none", () => {
  expect(["عبد الله علي", "أبو فهد", "د. سارة", "Sara Ali", "", "0500000000", "http://x.co", "،"].map(firstName))
    .toEqual(["عبد الله", "أبو فهد", "د. سارة", "Sara", "", "", "", ""]);
  expect(leadMessage({ ...lead, name: "" }).text.startsWith("هلا 👋")).toBe(true);
});
it("links only to a Saudi mobile and keeps the text intact", () => {
  const { text } = leadMessage(noPlan);
  for (const [mobile, host] of [[false, "web.whatsapp.com"], [true, "api.whatsapp.com"]] as const) {
    const link = new URL(leadWhatsAppLink(noPlan, text, mobile));
    expect(link.host + link.pathname).toBe(host + "/send");
    expect(link.searchParams.get("phone")).toBe("966500000000");
    expect(link.searchParams.get("text")).toBe(text);
  }
  expect(leadWhatsAppLink({ ...lead, phone: "+201000000000" }, text)).toBe("");
});
it("puts the staff name in the message and suggests saving the contact after opening WhatsApp", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...window.navigator, clipboard: { writeText } });
  state.data = { total: 1, page: 1, pageSize: 20, rows: [{ ...lead, _id: "qa", requestId: "qa", staffNote: "",
    marketingConsent: false, source: "", campaign: "", medium: "", referrerHost: "", location: "",
    createdAt: "2026-12-28T09:00:00Z" }] };
  render(<LandingLeadsPage />);
  fireEvent.change(screen.getByLabelText("اسمك في رسالة الواتساب"), { target: { value: "سارة" } });
  expect(screen.getByTestId("lead-message").textContent).toContain("معك سارة من بيسك دايت");
  const link = screen.getByRole("link", { name: "واتساب" });
  expect(decodeURIComponent(link.getAttribute("href")!)).toContain("معك سارة من بيسك دايت");
  const save = screen.getByRole("button", { name: "حفظ المتابعة" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  link.addEventListener("click", event => event.preventDefault());
  fireEvent.click(link);
  expect(save.disabled).toBe(false);
  expect(writeText).toHaveBeenCalledWith(screen.getByTestId("lead-message").textContent);
  expect(await screen.findByText(/الرسالة اتنسخت.*حفظ المتابعة/)).toBeTruthy();
  expect((screen.getByLabelText("حالة المتابعة") as HTMLSelectElement).value).toBe("contacted");
  cleanup();
  render(<LandingLeadsPage />);
  expect((screen.getByLabelText("اسمك في رسالة الواتساب") as HTMLInputElement).value).toBe("سارة");
});
