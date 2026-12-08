import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, Section, SectionHeader, buttonClass } from "@/components/ui";
import { FaqList, JsonLd, PriceTable } from "@/components/price-list";
import { ProductCard } from "@/components/product-card";
import { effectivePrice, getCategory, getCategoryProducts } from "@/lib/catalogue";
import { DEFAULT_SETTINGS } from "@/lib/quote/defaults";
import { priceAnswer, rangeText, sizeFact, unpricedNote } from "@/lib/seo/answers";
import { categorySeo, SHOP_FAQS, sentenceCase, titleCase } from "@/lib/seo/categories";
import { groupBySize, parseSizeSlug, priceRange, sizeDimension } from "@/lib/seo/sizes";
import { SHARE_IMAGE, breadcrumbLd, clip, collectionLd, faqLd, monthLabel, pageTitle } from "@/lib/seo/structured";
import { SITE, formatNaira, whatsappLink } from "@/lib/site";

/**
 * One size of one category ("10kVA inverter prices in Nigeria"): the searches people type most.
 * Exists only when at least two published products share the size (lib/seo/sizes.ts), so there is
 * never a page built around a single product; otherwise 404.
 */

export const revalidate = 60;

type Props = { params: Promise<{ slug: string; size: string }> };

async function load(slug: string, sizeSegment: string) {
  const dim = sizeDimension(slug);
  if (!dim) return null;
  const value = parseSizeSlug(sizeSegment, dim.unit);
  if (value == null) return null;
  const category = await getCategory(slug);
  if (!category) return null;
  const groups = groupBySize(await getCategoryProducts(category.id), dim);
  const index = groups.findIndex((g) => g.value === value);
  const group = groups[index];
  if (!group?.hasPage) return null;
  const seo = categorySeo(category.slug, category.name);
  const month = monthLabel();
  const items = group.products.map((p) => ({ name: p.name, price: effectivePrice(p) }));
  const subject = `${group.label} ${seo.one}`;
  const fact = sizeFact(category.slug, value, group.label, dim.unit, {
    depthOfDischarge: DEFAULT_SETTINGS.depthOfDischarge.lithium,
    inverterEfficiency: DEFAULT_SETTINGS.inverterEfficiency,
    powerFactor: DEFAULT_SETTINGS.inverterPowerFactor,
  });
  const price = priceAnswer(subject, `${group.label} ${seo.many}`, items, month);
  // With a size fact, skip the category's first written FAQ: for inverters and lithium batteries it is the
  // general form of the same answer (lib/seo/categories.ts keeps it first for that reason).
  const general = fact ? seo.faqs.slice(1, 3) : seo.faqs.slice(0, 2);
  const faqs = [...(price ? [price] : []), ...(fact ? [fact] : []), ...general, SHOP_FAQS[0]];
  // The nearest sizes that have their own page, for "other sizes" links.
  const others = groups.filter((g) => g.hasPage && g.value !== value);
  return { category, dim, group, seo, month, items, subject, faqs, others };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, size } = await params;
  const d = await load(slug, size);
  if (!d) return {};
  const { category, group, seo, month, items, subject } = d;
  const { lo, hi, priced } = priceRange(items, (x) => x.price);
  const priceText = lo && hi && priced > 1 ? ` from ${formatNaira(lo.price)} to ${formatNaira(hi.price)}` : lo ? ` at ${formatNaira(lo.price)}` : "";
  const brands = [...new Set(group.products.flatMap((p) => (p.brand ? [p.brand.name] : [])))];
  return {
    title: pageTitle(`${group.label} ${titleCase(seo.one)} Price in Nigeria (${month})`),
    description: clip(
      `${group.products.length} ${group.label} ${seo.many}${brands.length ? ` (${brands.slice(0, 4).join(", ")})` : ""}${priceText} in ${month}. Collect in Alaba, Lagos or get delivery anywhere in Nigeria.`,
    ),
    alternates: { canonical: `/categories/${category.slug}/${group.slug}` },
    openGraph: { title: `${sentenceCase(subject)} prices in Nigeria`, url: `/categories/${category.slug}/${group.slug}`, images: [SHARE_IMAGE] },
  };
}

export default async function SizePage({ params }: Props) {
  const { slug, size } = await params;
  const d = await load(slug, size);
  if (!d) notFound();
  const { category, dim, group, seo, month, items, subject, faqs, others } = d;
  const path = `/categories/${category.slug}/${group.slug}`;
  const categoryPath = `/categories/${category.slug}`;
  const title = `${sentenceCase(subject)} prices in Nigeria`;
  const range = rangeText(items);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([
            ["Products", "/products"],
            [category.name, categoryPath],
            [group.label, path],
          ]),
          collectionLd(title, path, `${group.label} ${seo.many} at ${SITE.shortName}, with current prices.`, group.products),
          faqLd(faqs),
        ]}
      />
      <Section tone="page" className="py-10 sm:py-14">
        <Container>
          <nav aria-label="Breadcrumb" className="text-sm text-muted">
            <Link href="/products" className="hover:text-strong">Products</Link>
            {" / "}
            <Link href={categoryPath} className="hover:text-strong">{category.name}</Link>
            {" / "}
            <span>{group.label}</span>
          </nav>
          <SectionHeader as="h1" className="mt-4" eyebrow={`Current prices, ${month}`} title={title} />
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
            {group.products.length} {group.label} {seo.many} at {SITE.shortName}
            {range ? `, ${range}` : ""}.{unpricedNote(items)} Prices are in naira with no VAT added; collect from our shop in Alaba International Market or get
            delivery anywhere in Nigeria.
          </p>

          <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {group.products.map((p) => (
              <li key={p.id}>
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      <Section tone="surface" className="border-t border-line py-12 sm:py-16">
        <Container className="space-y-14">
          <section>
            <h2 className="text-title">
              {sentenceCase(subject)} price list, {month}
            </h2>
            <PriceTable products={group.products} dim={dim} caption={`${sentenceCase(subject)} prices, ${month}`} />
          </section>

          <FaqList title={`Questions about ${group.label} ${seo.many}`} items={faqs} />

          {others.length > 0 && (
            <section>
              <h2 className="text-title">Other sizes</h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {others.map((g) => (
                  <li key={g.slug}>
                    <Link href={`${categoryPath}/${g.slug}`} className={buttonClass({ variant: "outline", size: "sm" })}>
                      {g.label} {seo.many} <span className="numeric text-muted">({g.products.length})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-wrap gap-3">
            <Link href={categoryPath} className={buttonClass({ variant: "outline", size: "lg" })}>
              All {seo.many} with prices
            </Link>
            {seo.systemPart && (
              <Link href="/solar-quote" className={buttonClass({ variant: "outline", size: "lg" })}>
                Is {group.label} right for you? Get a free quote
              </Link>
            )}
            <a
              href={whatsappLink(`Hello ${SITE.shortName}, I want to ask about your ${group.label} ${seo.many}.`)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "lg" })}
            >
              Ask on WhatsApp
            </a>
          </div>
        </Container>
      </Section>
    </>
  );
}
