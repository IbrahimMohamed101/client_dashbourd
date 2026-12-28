/** The prepared WhatsApp text for a website request. Staff read and can edit it in WhatsApp before sending. */
export type WhatsAppLead = {
  name: string; phone: string; status: string;
  daysCount: number | null; grams: number | null; mealsPerDay: number | null;
  planSelectionStatus?: "selected" | "unselected";
  content?: string; fulfillmentMethod?: "delivery" | "pickup" | "unspecified";
  verifiedSubscription?: unknown;
};
export type LeadMessage = { kind: "plan" | "help" | "followup" | "greeting"; label: string; text: string };

export const hasPlanChoice = (lead: WhatsAppLead) => lead.planSelectionStatus !== "unselected"
  && lead.daysCount != null && lead.grams != null && lead.mealsPerDay != null;
export const requestedOffer = (lead: WhatsAppLead) => (lead.content || "").split("|").includes("offer15");

// First words that are not a name on their own: «عبد الله», «أبو فهد», «د. سارة».
const NAME_PREFIX = /^(عبد|أبو|ابو|أم|ام|بن|\p{L}|\p{L}{1,2}[./])$/u;
/** The visitor typed this name, so anything that does not look like one is left out of the greeting. */
export function firstName(name: string) {
  const words = name.trim().split(/\s+/);
  const short = NAME_PREFIX.test(words[0]) ? words.slice(0, 2).join(" ") : words[0];
  return /^[\p{L}\p{M}][\p{L}\p{M}'. ]{1,23}$/u.test(short) ? short : "";
}
const days = (count: number) => count === 1 ? "يوم واحد" : count === 2 ? "يومين"
  : `${count} ${count <= 10 ? "أيام" : "يوم"}`;
const meals = (count: number) => count === 1 ? "وجبة يوميًا" : count === 2 ? "وجبتين يوميًا" : `${count} وجبات يوميًا`;

export function leadMessage(lead: WhatsAppLead, staffName = ""): LeadMessage {
  const name = firstName(lead.name || "");
  const staff = staffName.trim();
  const hello = `هلا${name ? " " + name : ""} 👋`;
  const intro = `معك ${staff ? staff + " من" : "فريق"} بيسك دايت`;
  if (lead.verifiedSubscription || lead.status === "converted" || lead.status === "not_interested") {
    return { kind: "greeting", label: "ترحيب بس", text: `${hello}\n${intro}.` };
  }
  if (lead.status !== "new") {
    return { kind: "followup", label: "متابعة", text:
      `${hello}\n${intro}، طلبك لسه عندنا 🌿\nوش اللي حاب تعرفه أكثر: السعر، التوصيل، ولا الأصناف؟` };
  }
  if (hasPlanChoice(lead)) {
    const choice = [days(lead.daysCount!), `${lead.grams} جرام`, meals(lead.mealsPerDay!),
      ...(lead.fulfillmentMethod === "delivery" ? ["توصيل"] : lead.fulfillmentMethod === "pickup" ? ["استلام من الفرع"] : [])];
    return { kind: "plan", label: "أول رسالة — اختار باقة", text: [hello, `${intro}، وصلنا طلبك 💚`,
      `اخترت: ${choice.join("، ")}.`,
      requestedOffer(lead) ? "وسجلت لخصم الموقع 15% على قيمة الباقة، نراجعه معك ونعطيك السعر النهائي."
        : "نراجع التفاصيل معك ونعطيك السعر النهائي.",
      "متى حاب تبدأ؟"].join("\n") };
  }
  return { kind: "help", label: "أول رسالة — لسه ماختارش باقة", text: [hello,
    `${intro}، وصلنا تسجيلك ${requestedOffer(lead) ? "لخصم 15% على الباقة" : "من الموقع"} 💚`,
    "نساعدك تختار اللي يناسبك في دقيقة.", "كم وجبة تحتاج باليوم؟",
    "1️⃣ وجبة", "2️⃣ وجبتين", "3️⃣ ثلاث أو أكثر"].join("\n") };
}

/** iPadOS introduces itself as a Mac, so touch points tell the two apart. */
function isPhoneOrTablet() {
  const { userAgent, maxTouchPoints } = window.navigator;
  return /Android|iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}
// wa.me rewrites the text on its way to WhatsApp and turns every emoji into «�» (checked 2026-12-28).
// Computers go straight to WhatsApp Web; phones hand this address to the app itself.
export function leadWhatsAppLink(lead: WhatsAppLead, text: string, mobile = isPhoneOrTablet()) {
  const digits = lead.phone.replace(/\D/g, "");
  if (!/^9665\d{8}$/.test(digits)) return "";
  return `https://${mobile ? "api" : "web"}.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`;
}

/** A safety net if WhatsApp changes how it reads links: the exact text is also put on the clipboard. */
export async function copyMessage(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const STAFF_NAME_KEY = "landing-leads:staff-name";
export function readStaffName() {
  try { return window.localStorage.getItem(STAFF_NAME_KEY) ?? ""; } catch { return ""; }
}
export function storeStaffName(name: string) {
  try { window.localStorage.setItem(STAFF_NAME_KEY, name.trim()); } catch { /* kept for this visit only */ }
}
