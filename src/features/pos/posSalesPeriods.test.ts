import { describe, expect, it } from "vitest";
import { periodRange } from "./posSalesPeriods";

describe("sales log periods", () => {
  it("crosses month and year ends", () => {
    expect(periodRange("yesterday", "2027-01-01")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(periodRange("week", "2027-01-03")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(periodRange("month", "2027-02-10")).toEqual({ from: "2027-02-01", to: "2027-02-10" });
    expect(periodRange("yesterday", "2028-03-01")).toEqual({ from: "2028-02-29", to: "2028-02-29" });
  });
});
