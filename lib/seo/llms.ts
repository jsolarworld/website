import "server-only";
import { effectivePrice, stockStatus } from "../catalogue";
import { db } from "../db";
import { rangeText } from "./answers";
import { categorySeo, sentenceCase } from "./categories";
import { groupBySize, MIN_BRAND_PRODUCTS_INDEXED, sizeDimension } from "./sizes";
import { monthLabel } from "./structured";
import { SITE, WARRANTY, formatNaira, mapsLink } from "../site";

/**
 * /llms.txt and /llms-full.txt (llmstxt.org): the shop's facts and price lists as plain Markdown, for AI
 * assistants that read a site before quoting it. Built from the database and the owner's verified facts,
 * so they say exactly what the pages say.
 */

const at = (path: string) => `${SITE.url}${path}`;
const unpriced = (products: { priceNgn: number | null }[]) => {
  const n = products.filter((p) => p.priceNgn == null).length;
  return n === 0 ? "" : `; ${n} priced on request`;
};

function facts() {
  return [
    `- Name: ${SITE.name} (also "${SITE.shortName}"), a registered business name, CAC BN 9403389.`,
    `- Shop: ${SITE.address}, Nigeria. ${SITE.hours} [Google Maps listing, with reviews](${mapsLink}).`,
    `- Phone: ${SITE.phones.join(", ")} (WhatsApp ${SITE.phones[0]}). Email: ${SITE.email}.`,
    "- Delivery: to all 36 states of Nigeria. Transport is paid by the buyer and agreed on WhatsApp before anything is sent. Or collect from the shop.",
    "- Prices: in naira, no VAT added. A price is locked once payment is confirmed.",
    "- Payment for online orders: bank transfer to the business's own account, shown on the order page.",
    "- Returns: only unopened and unused items, brought back on the day of purchase.",
    `- Warranty (longest, varies by model): ${WARRANTY.map((w) => `${w.label.toLowerCase()} ${w.value}`).join("; ")}.`,
    "- Installation: complete solar systems (inverter, batteries and solar panels together), designed with the customer by the shop's engineers.",
    `- Social: ${SITE.socials.map((s) => `[${s.name}](${s.url})`).join(", ")}.`,
  ];
}

async function catalogue() {
  const [categories, products] = await Promise.all([
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    db.product.findMany({
      where: { status: "PUBLISHED" },
      include: { brand: true },
      orderBy: [{ priceNgn: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    }),
  ]);
  return categories
    .map((c) => ({ category: c, seo: categorySeo(c.slug, c.name), products: products.filter((p) => p.categoryId === c.id) }))
    .filter((x) => x.products.length > 0);
}

export async function llmsTxt() {
  const groups = await catalogue();
  const month = monthLabel();
  const brands = new Map<string, { name: string; slug: string; count: number }>();
  for (const g of groups)
    for (const p of g.products)
      if (p.brand) brands.set(p.brand.slug, { name: p.brand.name, slug: p.brand.slug, count: (brands.get(p.brand.slug)?.count ?? 0) + 1 });

  const lines = [
    `# ${SITE.name}`,
    "",
    `> Solar equipment shop in Alaba International Market, Lagos, Nigeria. Sells and installs inverters, lithium batteries, solar panels, solar street lights, solar water pumps and complete solar systems, with delivery to all 36 states. Every price on ${new URL(SITE.url).host} is the shop's current price in naira (${month}).`,
    "",
    "## Facts",
    ...facts(),
    "",
    `## Price lists (${month})`,
    ...groups.map((g) => {
      const range = rangeText(g.products.map((p) => ({ name: p.name, price: effectivePrice(p) })));
      return `- [${sentenceCase(g.seo.one)} prices in Nigeria](${at(`/categories/${g.category.slug}`)}): ${g.products.length} ${g.products.length === 1 ? g.seo.one : g.seo.many}${range ? `, ${range}` : ""}${unpriced(g.products)}`;
    }),
    "",
    "## Prices by size",
    ...groups.flatMap((g) => {
      const dim = sizeDimension(g.category.slug);
      if (!dim) return [];
      return groupBySize(g.products, dim)
        .filter((s) => s.hasPage)
        .map((s) => {
          const range = rangeText(s.products.map((p) => ({ name: p.name, price: effectivePrice(p) })));
          return `- [${s.label} ${g.seo.one} prices](${at(`/categories/${g.category.slug}/${s.slug}`)}): ${s.products.length} models${range ? `, ${range}` : ""}${unpriced(s.products)}`;
        });
    }),
    "",
    "## Brands",
    ...[...brands.values()]
      .filter((b) => b.count >= MIN_BRAND_PRODUCTS_INDEXED)
      .sort((a, b) => b.count - a.count)
      .map((b) => `- [${b.name} prices in Nigeria](${at(`/brands/${b.slug}`)}): ${b.count} products`),
    "",
    "## Tools and pages",
    `- [Free solar quote](${at("/solar-quote")}): lists your appliances and recommends an inverter, battery and solar panels with prices.`,
    `- [All products](${at("/products")}): search and filter the whole catalogue.`,
    `- [About and contact](${at("/about")}): the shop, map, phones and warranty table.`,
    `- [Delivery](${at("/delivery")}), [Returns and warranty](${at("/returns-and-warranty")}), [Terms](${at("/terms")}), [Privacy](${at("/privacy")})`,
    "",
    "## Optional",
    `- [Every product with its price](${at("/llms-full.txt")})`,
    "",
  ];
  return lines.join("\n");
}

export async function llmsFullTxt() {
  const [groups, templates] = await Promise.all([catalogue(), db.category.findMany({ select: { id: true, specTemplate: true } })]);
  const month = monthLabel();
  const lines = [
    `# ${SITE.name}: every product with its price (${month})`,
    "",
    `> Current prices in naira, no VAT added, at ${SITE.address}. Delivery to all 36 states. "Price on request" means the price is sent on WhatsApp (${SITE.phones[0]}).`,
    "",
  ];
  for (const g of groups) {
    const template = ((templates.find((t) => t.id === g.category.id)?.specTemplate ?? []) as unknown as { key: string; label: string; unit?: string }[]);
    lines.push(`## ${g.category.name}`, "");
    for (const p of g.products) {
      const specs = (p.specs ?? {}) as Record<string, string | number>;
      const specText = template
        .filter((f) => specs[f.key] != null && specs[f.key] !== "")
        .map((f) => `${f.label} ${specs[f.key]}${f.unit ? ` ${f.unit}` : ""}`)
        .join(", ");
      const price = effectivePrice(p);
      const parts = [
        price != null ? formatNaira(price) : "Price on request",
        stockStatus(p).label,
        p.brand ? `Brand ${p.brand.name}` : null,
        specText || null,
        p.warranty ? `Warranty ${p.warranty}` : null,
      ].filter(Boolean);
      lines.push(`- [${p.name}](${at(`/products/${p.slug}`)}): ${parts.join(" · ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
