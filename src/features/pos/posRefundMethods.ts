import type { PosInvoice } from "./financialApi";

export function refundDefaultMethod(method: PosInvoice["tender"]["method"]): "cash" | "network" | "external" | null {
  // Paid both ways: only the cashier knows how the money goes back.
  if (method === "split") return null;
  return method === "cash" ? "cash" : method === "network" ? "network" : "external";
}
