import { describe, expect, it } from "vitest";
import type { Addon } from "@/types/addonTypes";
import { effectiveAddonDuration, resolveAddonDurationOptions } from "./addonDurationOptions";

const packages = [
  { id: "p7", daysCount: 7 },
  { id: "p26", daysCount: 26 },
  { id: "p30", daysCount: 30 },
];

const salad = {
  id: "salad",
  planPrices: [
    { basePlanId: "p7", priceHalala: 7000, priceSar: 70, isActive: true },
    { basePlanId: "p26", priceHalala: 23400, priceSar: 234, isActive: true },
    { basePlanId: "p30", priceHalala: 27000, priceSar: 270, isActive: true },
  ],
} as unknown as Addon;

describe("resolveAddonDurationOptions", () => {
  it("offers shorter lengths with their own price, up to the package length", () => {
    expect(resolveAddonDurationOptions(salad, "p30", packages)).toEqual([
      { days: 7, priceSar: 70, isPlanLength: false },
      { days: 26, priceSar: 234, isPlanLength: false },
      { days: 30, priceSar: 270, isPlanLength: true },
    ]);
    expect(resolveAddonDurationOptions(salad, "p7", packages)).toEqual([
      { days: 7, priceSar: 70, isPlanLength: true },
    ]);
  });

  it("defaults to the package length and honours a chosen length", () => {
    const options = resolveAddonDurationOptions(salad, "p26", packages);
    expect(effectiveAddonDuration(undefined, options)?.days).toBe(26);
    expect(effectiveAddonDuration(7, options)?.priceSar).toBe(70);
    expect(effectiveAddonDuration(30, options)?.days).toBe(26);
  });

  it("returns nothing until a package is chosen", () => {
    expect(resolveAddonDurationOptions(salad, "", packages)).toEqual([]);
  });
});
