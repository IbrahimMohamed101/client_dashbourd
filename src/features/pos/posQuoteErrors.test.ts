import { describe, expect, it } from "vitest";
import { financeQuoteErrorMessage } from "./posQuoteErrors";

describe("automatic finance quote error guidance", () => {
  it.each([
    ["POS_PRICE_UNAVAILABLE", /غير مسعّرة في هذه القناة/],
    ["POS_PRODUCT_UNAVAILABLE", /لم يعد متاحًا/],
    ["POS_ADDON_UNAVAILABLE", /إضافة في السلة لم تعد متاحة/],
    ["POS_QUOTE_INVALID", /راجع الأحجام والكميات/],
    ["POS_CATALOG_CONFLICT", /تم نشر منيو أحدث/],
  ])("%s gets its own message and says no sale was recorded", (code, pattern) => {
    const message = financeQuoteErrorMessage({ code, status: 409, message: "server text" }, true);
    expect(message).toMatch(pattern);
    expect(message).toContain("لم يتم تسجيل أي عملية بيع.");
  });

  it.each([401, 403])("HTTP %i asks the cashier to sign in again", (status) => {
    const message = financeQuoteErrorMessage({ status }, true);
    expect(message).toMatch(/سجّل الدخول مرة أخرى/);
    expect(message).toContain("لم يتم تسجيل أي عملية بيع.");
  });

  it("falls back to a connection message on network failure", () => {
    expect(financeQuoteErrorMessage({}, true)).toBe("تعذر الاتصال بالسيرفر. لم يتم تسجيل أي عملية بيع.");
  });
});
