import { formatNaira, SITE } from "../site";
import type { CategorySeo, QA } from "./categories";
import { batteryHours, priceRange, type SizeUnit } from "./sizes";

/**
 * Answers written from the catalogue, for the FAQ blocks on price-list pages and in llms.txt. Pure.
 * Every number here comes from the products passed in (staff's prices) or from the quote tool's own
 * settings, so an answer can never quote a price the shop no longer charges.
 */

export interface PricedItem {
  name: string;
  price: number | null;
}

/** "an inverter", "a lithium battery". */
export const withArticle = (word: string) => `${/^[aeio]/i.test(word) ? "an" : "a"} ${word}`;

/**
 * The prices of a group, as a phrase that never claims more than the data shows:
 * "from ₦180,000 (Small) to ₦900,000 (Big)", "₦1,300,000 each", "₦400,000 (Only priced one)", or null
 * when nothing is priced. Unpriced items are left to `unpricedNote`.
 */
export function rangeText(items: PricedItem[]) {
  const r = priceRange(items, (x) => x.price);
  if (!r.lo || !r.hi) return null;
  if (r.priced === 1) return `${formatNaira(r.lo.price)} (${r.lo.product.name})`;
  if (r.lo.price === r.hi.price) return `${formatNaira(r.lo.price)} each`;
  return `from ${formatNaira(r.lo.price)} (${r.lo.product.name}) to ${formatNaira(r.hi.price)} (${r.hi.product.name})`;
}

/** " 10 have no published price yet: ask us on WhatsApp." when some items have no price. */
export function unpricedNote(items: PricedItem[]) {
  const unpriced = items.filter((x) => x.price == null).length;
  if (unpriced === 0) return "";
  return unpriced === 1 ? " One has no published price yet: ask us on WhatsApp." : ` ${unpriced} have no published price yet: ask us on WhatsApp.`;
}

/** The price question for a category, a size or a brand: "How much is an inverter in Nigeria?" */
export function priceAnswer(subjectOne: string, subjectMany: string, items: PricedItem[], month: string): QA | null {
  const range = rangeText(items);
  if (!range) return null;
  const priced = items.filter((x) => x.price != null);
  const a =
    priced.length === 1
      ? `At ${SITE.shortName}, the ${priced[0].name} costs ${formatNaira(priced[0].price!)} in ${month}, with no VAT added.${unpricedNote(items)}`
      : `At ${SITE.shortName}, ${subjectMany} cost ${range} in ${month}, with no VAT added.${unpricedNote(items)}`;
  return { q: `How much is ${withArticle(subjectOne)} in Nigeria?`, a };
}

/** The category's computed answers (price, the most stocked size, warranty, installation), then its written ones. */
export function categoryAnswers({
  seo,
  items,
  month,
  topSize,
}: {
  seo: CategorySeo;
  items: PricedItem[];
  month: string;
  /** The size with the most models, e.g. { label: "10kVA", items }. */
  topSize?: { label: string; items: PricedItem[] } | null;
}): QA[] {
  const out: QA[] = [];
  const price = priceAnswer(seo.one, seo.many, items, month);
  if (price) out.push(price);
  if (topSize && topSize.items.length > 1) {
    const size = priceAnswer(`${topSize.label} ${seo.one}`, `${topSize.label} ${seo.many}`, topSize.items, month);
    if (size) out.push(size);
  }
  if (seo.warranty) {
    out.push({
      q: `What warranty do your ${seo.many} have?`,
      a: `Our ${seo.many} carry a warranty of ${seo.warranty}, depending on the model; we confirm the cover for your model when you order. Misuse, unauthorised modification or bad installation may void it.`,
    });
  }
  if (seo.systemPart) {
    out.push({
      q: `Do you install ${seo.many}?`,
      a: "We install complete solar systems (inverter, batteries and solar panels together), and our engineers confirm the design with you first. Our free solar quote tool shows the system your appliances need.",
    });
  }
  return [...out, ...seo.faqs];
}

/** "7.2" or "14": hours to one decimal below ten, whole hours above. */
export const hoursText = (h: number) => (h < 10 ? String(Math.round(h * 10) / 10) : String(Math.round(h)));

/** What a size means in practice, where that is arithmetic rather than opinion. */
export function sizeFact(
  categorySlug: string,
  value: number,
  label: string,
  unit: SizeUnit,
  settings: { depthOfDischarge: number; inverterEfficiency: number; powerFactor: number },
): QA | null {
  if (categorySlug === "inverters" && unit === "kVA") {
    const usual = Math.round(value * 1000 * settings.powerFactor);
    return {
      q: `How many watts can a ${label} inverter carry?`,
      a: `Most inverters deliver about ${Math.round(settings.powerFactor * 100)}% of their kVA rating as watts, so a ${label} inverter runs up to about ${usual.toLocaleString("en-NG")} W at once; some are rated at the full ${(value * 1000).toLocaleString("en-NG")} W. Leave room for the start-up surge of fridges, pumps and air conditioners.`,
    };
  }
  if (categorySlug === "lithium-batteries" && unit === "kWh") {
    const h = (w: number) => hoursText(batteryHours(value, w, settings.depthOfDischarge, settings.inverterEfficiency));
    const usable = Math.round(settings.depthOfDischarge * settings.inverterEfficiency * 100);
    return {
      q: `How long will a ${label} lithium battery last?`,
      a: `With about ${usable}% of it usable once the reserve and the inverter's losses are allowed for, a ${label} battery runs roughly ${h(300)} hours at 300 W (fans, lights and a TV), ${h(1000)} hours at 1,000 W and ${h(2000)} hours at 2,000 W.`,
    };
  }
  return null;
}
