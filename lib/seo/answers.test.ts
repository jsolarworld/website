import { describe, expect, it } from "vitest";
import { categoryAnswers, hoursText, priceAnswer, rangeText, sizeFact, withArticle } from "./answers";
import { CATEGORY_SEO } from "./categories";

const SETTINGS = { depthOfDischarge: 0.8, inverterEfficiency: 0.9, powerFactor: 0.8 };
// formatNaira may use a narrow no-break space; compare digits only.
const plain = (s: string) => s.replace(/\s/g, " ");

describe("answers", () => {
  it("picks a or an", () => {
    expect(withArticle("inverter")).toBe("an inverter");
    expect(withArticle("lithium battery")).toBe("a lithium battery");
    expect(withArticle("10kVA inverter")).toBe("a 10kVA inverter");
  });

  it("quotes the cheapest and dearest priced product, and counts the unpriced", () => {
    const items = [
      { name: "Small", price: 200_000 },
      { name: "Big", price: 900_000 },
      { name: "Unpriced", price: null },
    ];
    expect(plain(rangeText(items)!)).toMatch(/^from .*200,000 \(Small\) to .*900,000 \(Big\)$/);
    expect(plain(rangeText([{ name: "A", price: 5 }, { name: "B", price: 5 }])!)).toMatch(/5 each$/);
    expect(plain(rangeText([{ name: "A", price: 5 }, { name: "B", price: null }])!)).toMatch(/5 \(A\)$/);
    const qa = priceAnswer("inverter", "inverters", items, "December 2026")!;
    expect(qa.q).toBe("How much is an inverter in Nigeria?");
    expect(plain(qa.a)).toContain("in December 2026");
    expect(qa.a).toContain("One has no published price yet");
  });

  it("names the product when only one is priced, and says nothing when none is", () => {
    const qa = priceAnswer("inverter", "inverters", [{ name: "Only", price: 300_000 }], "May 2027")!;
    expect(qa.a).toMatch(/the Only costs/);
    expect(priceAnswer("inverter", "inverters", [{ name: "x", price: null }], "May 2027")).toBeNull();
  });

  it("adds warranty and installation answers only where the owner's facts allow", () => {
    const items = [{ name: "a", price: 1 }, { name: "b", price: 2 }];
    const inverters = categoryAnswers({ seo: CATEGORY_SEO.inverters, items, month: "M" }).map((x) => x.q);
    expect(inverters).toContain("What warranty do your inverters have?");
    expect(inverters).toContain("Do you install inverters?");
    const pumps = categoryAnswers({ seo: CATEGORY_SEO["solar-pumps"], items, month: "M" }).map((x) => x.q);
    expect(pumps.some((q) => q.includes("warranty"))).toBe(false);
    expect(pumps.some((q) => q.includes("install"))).toBe(false);
  });

  it("works out an inverter's usual watts and a battery's hours", () => {
    expect(sizeFact("inverters", 10, "10kVA", "kVA", SETTINGS)!.a).toContain("8,000 W");
    const battery = sizeFact("lithium-batteries", 10, "10kWh", "kWh", SETTINGS)!;
    expect(battery.a).toContain("24 hours at 300 W");
    expect(battery.a).toContain("7.2 hours at 1,000 W");
    expect(battery.a).toContain("3.6 hours at 2,000 W");
    expect(sizeFact("solar-street-lights", 80, "80W", "W", SETTINGS)).toBeNull();
  });

  it("rounds hours sensibly", () => {
    expect(hoursText(7.24)).toBe("7.2");
    expect(hoursText(14.4)).toBe("14");
    expect(hoursText(3)).toBe("3");
  });
});
