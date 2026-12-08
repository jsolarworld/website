/**
 * Product sizes for price lists and size pages ("10kVA inverter price in Nigeria"). Pure: no database.
 *
 * A size is read from the product's `specs` (the category's spec template), so it is whatever staff
 * entered, never guessed. A size page exists only when at least `MIN_PRODUCTS_FOR_SIZE_PAGE` published
 * products share the size, so no page is built around a single product (Google calls those doorways).
 */

export type SizeUnit = "kVA" | "kWh" | "W";

export interface SizeDimension {
  /** The key in Product.specs. */
  key: string;
  unit: SizeUnit;
}

/** Categories whose products are bought by size, and the spec that holds it. */
export const SIZE_DIMENSIONS: Record<string, SizeDimension> = {
  inverters: { key: "ratedKva", unit: "kVA" },
  "lithium-batteries": { key: "capacityKwh", unit: "kWh" },
  "solar-street-lights": { key: "watts", unit: "W" },
  "solar-panels": { key: "watts", unit: "W" },
  stabilizers: { key: "ratedKva", unit: "kVA" },
};

export const MIN_PRODUCTS_FOR_SIZE_PAGE = 2;
/** The same rule for brand pages: a brand with fewer products is noindex and left out of the sitemap. */
export const MIN_BRAND_PRODUCTS_INDEXED = 2;

export const sizeDimension = (categorySlug: string): SizeDimension | null => SIZE_DIMENSIONS[categorySlug] ?? null;

/** The product's size, or null when it was not entered (or is not a positive number). */
export function sizeOf(specs: unknown, dim: SizeDimension): number | null {
  if (!specs || typeof specs !== "object") return null;
  const raw = (specs as Record<string, unknown>)[dim.key];
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Two decimals at most ("5.12kWh"), no trailing zeros ("10kVA", not "10.00kVA").
const trim = (n: number) => String(Math.round(n * 100) / 100);

/** "5.5kVA", "17.5kWh", "80W": how the size is written in titles and tables. */
export const formatSize = (value: number, unit: SizeUnit) => `${trim(value)}${unit}`;

/** "5-5kva", "17-5kwh", "80w": the size's URL segment. */
export const sizeSlug = (value: number, unit: SizeUnit) => `${trim(value).replace(".", "-")}${unit.toLowerCase()}`;

/** The size in a URL segment, or null when the segment is not a size of this unit. */
export function parseSizeSlug(slug: string, unit: SizeUnit): number | null {
  const m = new RegExp(`^(\\d{1,4})(?:-(\\d{1,2}))?${unit.toLowerCase()}$`).exec(slug);
  if (!m) return null;
  const n = Number(m[2] ? `${m[1]}.${m[2]}` : m[1]);
  // Only the canonical spelling: "10kva" yes, "010kva" or "10-0kva" no (they would be duplicate pages).
  return n > 0 && sizeSlug(n, unit) === slug ? n : null;
}

export interface SizeGroup<T> {
  value: number;
  slug: string;
  label: string;
  products: T[];
  /** True when the group is big enough for its own page. */
  hasPage: boolean;
}

/** Products grouped by size, smallest first. Products with no size are left out. */
export function groupBySize<T extends { specs: unknown }>(products: T[], dim: SizeDimension): SizeGroup<T>[] {
  const groups = new Map<number, T[]>();
  for (const p of products) {
    const v = sizeOf(p.specs, dim);
    if (v == null) continue;
    const key = Number(trim(v));
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([value, items]) => ({
      value,
      slug: sizeSlug(value, dim.unit),
      label: formatSize(value, dim.unit),
      products: items,
      hasPage: items.length >= MIN_PRODUCTS_FOR_SIZE_PAGE,
    }));
}

/** Lowest and highest price among priced products, with the products that carry them. */
export function priceRange<T>(products: T[], priceOf: (p: T) => number | null) {
  let lo: { price: number; product: T } | null = null;
  let hi: { price: number; product: T } | null = null;
  let priced = 0;
  for (const p of products) {
    const price = priceOf(p);
    if (price == null) continue;
    priced++;
    if (!lo || price < lo.price) lo = { price, product: p };
    if (!hi || price > hi.price) hi = { price, product: p };
  }
  return { count: products.length, priced, lo, hi };
}

/** Rough hours a battery runs a steady load: usable energy (depth of discharge) less the inverter's losses. */
export function batteryHours(kwh: number, loadW: number, depthOfDischarge: number, inverterEfficiency: number) {
  return (kwh * 1000 * depthOfDischarge * inverterEfficiency) / loadW;
}
