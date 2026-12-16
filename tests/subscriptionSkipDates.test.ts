import { describe, expect, it } from "vitest";
import { buildSkipDates } from "@/lib/subscriptionSkipDates";

describe("buildSkipDates", () => {
  it("builds consecutive dates across a month boundary", () => {
    expect(buildSkipDates("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("returns a single day for days = 1", () => {
    expect(buildSkipDates("2026-12-20", 1)).toEqual(["2026-12-20"]);
  });

  it("rejects invalid input", () => {
    expect(buildSkipDates("", 2)).toEqual([]);
    expect(buildSkipDates("2026-12-20", 0)).toEqual([]);
    expect(buildSkipDates("2026-12-20", Number.NaN)).toEqual([]);
  });
});
