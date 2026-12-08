import { describe, expect, it } from "vitest";
import { batteryHours, formatSize, groupBySize, parseSizeSlug, priceRange, sizeOf, sizeSlug, SIZE_DIMENSIONS } from "./sizes";

const inverters = SIZE_DIMENSIONS.inverters;
const batteries = SIZE_DIMENSIONS["lithium-batteries"];

describe("sizes", () => {
  it("reads a size entered as a number or a numeric string, and nothing else", () => {
    expect(sizeOf({ ratedKva: 5.5 }, inverters)).toBe(5.5);
    expect(sizeOf({ ratedKva: "10" }, inverters)).toBe(10);
    expect(sizeOf({ ratedKva: "" }, inverters)).toBeNull();
    expect(sizeOf({ ratedKva: "about 5" }, inverters)).toBeNull();
    expect(sizeOf({ ratedKva: 0 }, inverters)).toBeNull();
    expect(sizeOf({}, inverters)).toBeNull();
    expect(sizeOf(null, inverters)).toBeNull();
  });

  it("writes sizes the way people search them", () => {
    expect(formatSize(5.5, "kVA")).toBe("5.5kVA");
    expect(formatSize(10, "kVA")).toBe("10kVA");
    expect(formatSize(5.12, "kWh")).toBe("5.12kWh");
    expect(formatSize(80, "W")).toBe("80W");
  });

  it("round-trips URL segments and refuses other spellings of the same size", () => {
    for (const [v, unit, slug] of [
      [5.5, "kVA", "5-5kva"],
      [10, "kVA", "10kva"],
      [17.5, "kWh", "17-5kwh"],
      [5.12, "kWh", "5-12kwh"],
      [80, "W", "80w"],
    ] as const) {
      expect(sizeSlug(v, unit)).toBe(slug);
      expect(parseSizeSlug(slug, unit)).toBe(v);
    }
    expect(parseSizeSlug("010kva", "kVA")).toBeNull();
    expect(parseSizeSlug("10-0kva", "kVA")).toBeNull();
    expect(parseSizeSlug("10kwh", "kVA")).toBeNull();
    expect(parseSizeSlug("10KVA", "kVA")).toBeNull();
    expect(parseSizeSlug("0kva", "kVA")).toBeNull();
  });

  it("groups by size, smallest first, and gives a page only to sizes with two or more products", () => {
    const products = [
      { name: "a", specs: { capacityKwh: 15 } },
      { name: "b", specs: { capacityKwh: 5 } },
      { name: "c", specs: { capacityKwh: "15" } },
      { name: "d", specs: {} },
    ];
    const groups = groupBySize(products, batteries);
    expect(groups.map((g) => [g.label, g.products.map((p) => p.name), g.hasPage])).toEqual([
      ["5kWh", ["b"], false],
      ["15kWh", ["a", "c"], true],
    ]);
  });

  it("finds the cheapest and dearest priced product, ignoring unpriced ones", () => {
    const r = priceRange([{ p: 300 }, { p: null }, { p: 100 }, { p: 900 }], (x) => x.p);
    expect(r.count).toBe(4);
    expect(r.priced).toBe(3);
    expect(r.lo?.price).toBe(100);
    expect(r.hi?.price).toBe(900);
    expect(priceRange([{ p: null }], (x) => x.p).lo).toBeNull();
  });

  it("estimates battery hours from usable energy and inverter losses", () => {
    // 10 kWh, 80% usable, 90% inverter efficiency: 7.2 kWh, so 7.2 h at 1,000 W.
    expect(batteryHours(10, 1000, 0.8, 0.9)).toBeCloseTo(7.2);
  });
});
