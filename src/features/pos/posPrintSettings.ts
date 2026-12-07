// Auto-print is a property of the till (the device with the printer), not of
// the user, so it lives in this browser's localStorage. Default: off.
export const AUTO_PRINT_KEY = "basicdiet:pos:auto-print:v1";

export function readAutoPrint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AUTO_PRINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAutoPrint(enabled: boolean): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (enabled) window.localStorage.setItem(AUTO_PRINT_KEY, "1");
    else window.localStorage.removeItem(AUTO_PRINT_KEY);
    return true;
  } catch {
    return false; // Storage blocked: the caller tells the cashier it was not saved.
  }
}
