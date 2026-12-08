import { SITE } from "../site";
import type { QA } from "./categories";

/** Small builders for the JSON-LD the price-list pages share. Render each with `jsonLd()` from lib/site.ts. */

export const absolute = (path: string) => `${SITE.url}${path}`;

/** BreadcrumbList from [name, path] pairs, first to last. */
export function breadcrumbLd(items: [name: string, path: string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: absolute(path) })),
  };
}

/** FAQPage of questions that are visible on the page (Google requires the answers to be shown). */
export function faqLd(qas: QA[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: qas.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
  };
}

/** A price-list page: a CollectionPage whose main entity lists the products in the order shown. */
export function collectionLd(name: string, path: string, description: string, products: { name: string; slug: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url: absolute(path),
    isPartOf: { "@id": `${SITE.url}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: absolute(`/products/${p.slug}`) })),
    },
  };
}

/**
 * The site's share card (app/opengraph-image.tsx). A page that sets its own `openGraph` loses the file-based
 * card, so price-list pages pass this in with their title.
 */
export const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${SITE.name}: solar equipment at current prices` };

const SUFFIX = ` — ${SITE.shortName}`;

/** A page title: with the " — J Solar World" suffix when it fits in about 60 characters, without it when not. */
export const pageTitle = (text: string) => (text.length + SUFFIX.length <= 62 ? text : { absolute: text });

const monthFmt = new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "Africa/Lagos" });

/** "December 2026": the month the prices on a page are current for (pages revalidate every minute). */
export const monthLabel = (d = new Date()) => monthFmt.format(d);

/** Trim a description to Google's snippet length on a word boundary. */
export function clip(text: string, max = 160) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}
