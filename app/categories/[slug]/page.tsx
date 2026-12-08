import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, Section, SectionHeader, buttonClass } from "@/components/ui";
import { BuyingGuide, FaqList, JsonLd, PriceTable, SizeTable } from "@/components/price-list";
import { ProductListing, type ListingQuery } from "@/components/product-listing";
import { effectivePrice, getBrands, getCategories, getCategory, getCategoryProducts } from "@/lib/catalogue";
import { categoryAnswers, rangeText, unpricedNote, withArticle } from "@/lib/seo/answers";
import { categorySeo, SHOP_FAQS, sentenceCase, titleCase } from "@/lib/seo/categories";
import { groupBySize, priceRange, sizeDimension } from "@/lib/seo/sizes";
import { SHARE_IMAGE, breadcrumbLd, clip, collectionLd, faqLd, monthLabel, pageTitle } from "@/lib/seo/structured";
import { SITE, formatNaira, whatsappLink } from "@/lib/site";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<ListingQuery> };

/** Everything the page and its metadata say, worked out once from the category's products. */
async function load(slug: string) {
  const category = await getCategory(slug);
  if (!category) return null;
  const products = await getCategoryProducts(category.id);
  const seo = categorySeo(category.slug, category.name);
  const dim = sizeDimension(category.slug);
  const sizes = dim ? groupBySize(products, dim) : [];
  const items = products.map((p) => ({ name: p.name, price: effectivePrice(p) }));
  const brands = [...new Map(products.flatMap((p) => (p.brand ? [[p.brand.slug, p.brand] as const] : []))).values()].map((b) => ({
    ...b,
    count: products.filter((p) => p.brandId === b.id).length,
  }));
  brands.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const month = monthLabel();
  const top = [...sizes].sort((a, b) => b.products.length - a.products.length)[0];
  const faqs = [
    ...categoryAnswers({
      seo,
      items,
      month,
      topSize: top ? { label: top.label, items: top.products.map((p) => ({ name: p.name, price: effectivePrice(p) })) } : null,
    }),
    ...SHOP_FAQS,
  ];
  return { category, products, seo, dim, sizes, items, brands, month, faqs };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).slug);
  if (!d) return {};
  const { category, products, seo, items, brands, month } = d;
  // Nothing on the shelf yet: keep it out of search results until there is something to show.
  if (products.length === 0) {
    return { title: category.name, alternates: { canonical: `/categories/${category.slug}` }, robots: { index: false, follow: true } };
  }
  const { lo, hi, priced } = priceRange(items, (x) => x.price);
  const brandText = brands.length > 1 ? ` from ${brands.length} brands` : brands.length === 1 ? ` from ${brands[0].name}` : "";
  const priceText = lo && hi && priced > 1 ? `, priced from ${formatNaira(lo.price)} to ${formatNaira(hi.price)} in ${month}` : "";
  return {
    title: pageTitle(`${titleCase(seo.one)} Prices in Nigeria (${month})`),
    description: clip(
      `${products.length} ${products.length === 1 ? seo.one : seo.many}${brandText}${priceText}. Collect at Alaba International Market, Lagos, or get delivery anywhere in Nigeria.`,
    ),
    alternates: { canonical: `/categories/${category.slug}` },
    openGraph: { title: `${sentenceCase(seo.one)} prices in Nigeria`, url: `/categories/${category.slug}`, images: [SHARE_IMAGE] },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const [d, query, categories, allBrands] = await Promise.all([load(slug), searchParams, getCategories(), getBrands()]);
  if (!d) notFound();
  const { category, products, seo, dim, sizes, items, brands, month, faqs } = d;
  const path = `/categories/${category.slug}`;
  const h1 = products.length > 0 ? `${sentenceCase(seo.one)} prices in Nigeria` : category.name;
  const range = rangeText(items);

  const structured =
    products.length > 0
      ? [
          breadcrumbLd([
            ["Products", "/products"],
            [category.name, path],
          ]),
          collectionLd(`${sentenceCase(seo.one)} prices in Nigeria`, path, seo.intro, products),
          faqLd(faqs),
        ]
      : [];

  return (
    <>
      <JsonLd data={structured} />
      <Section tone="page" className="py-10 sm:py-14">
        <Container>
          <nav aria-label="Breadcrumb" className="text-sm text-muted">
            <Link href="/products" className="hover:text-strong">Products</Link>
            {" / "}
            <span>{category.name}</span>
          </nav>
          <SectionHeader
            as="h1"
            className="mt-4"
            eyebrow={products.length > 0 ? `Current prices, ${month}` : "Category"}
            title={h1}
            lead={seo.intro || category.intro || undefined}
          />
          {products.length > 0 && (
            <p className="mt-4 max-w-3xl text-sm text-muted">
              {products.length} {products.length === 1 ? seo.one : seo.many}
              {brands.length > 1 ? ` from ${brands.length} brands` : ""}
              {range ? `, ${range}` : ""}.{unpricedNote(items)}{" "}
              <a href="#price-list" className="font-medium text-strong underline-offset-2 hover:underline">
                See the full price list
              </a>
              .
            </p>
          )}
          <div className="mt-8">
            <ProductListing basePath={path} query={query} categories={categories} brands={allBrands} lockedCategory={category.slug} />
          </div>
        </Container>
      </Section>

      {products.length > 0 && (
        <Section tone="surface" className="border-t border-line py-12 sm:py-16">
          <Container className="space-y-14">
            <section id="price-list" className="scroll-mt-24">
              <h2 className="text-title">
                {sentenceCase(seo.one)} price list, {month}
              </h2>
              <p className="mt-1 text-sm text-muted">
                Every {seo.one} we sell, cheapest first. Prices in naira with no VAT added; tap a name for photos and specifications.
              </p>
              <PriceTable products={products} dim={dim} caption={`${sentenceCase(seo.one)} prices at ${SITE.shortName}, ${month}`} />
            </section>

            {sizes.length > 1 && (
              <section id="sizes" className="scroll-mt-24">
                <h2 className="text-title">{sentenceCase(seo.one)} prices by size</h2>
                <SizeTable groups={sizes} basePath={path} caption={`${sentenceCase(seo.one)} prices by size`} />
              </section>
            )}

            {brands.length > 1 && (
              <section>
                <h2 className="text-title">{sentenceCase(seo.many)} by brand</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {brands.map((b) => (
                    <li key={b.id}>
                      <Link href={`/brands/${b.slug}#${category.slug}`} className={buttonClass({ variant: "outline", size: "sm" })}>
                        {b.name} {seo.many} <span className="numeric text-muted">({b.count})</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <BuyingGuide title={`How to choose ${withArticle(seo.one)}`} items={seo.guide} />
            <FaqList title={`Questions about ${seo.many}`} items={faqs} />

            <div className="flex flex-wrap gap-3">
              {seo.systemPart && (
                <Link href="/solar-quote" className={buttonClass({ variant: "outline", size: "lg" })}>
                  Not sure what size? Get a free solar quote
                </Link>
              )}
              <a
                href={whatsappLink(`Hello ${SITE.shortName}, I want to ask about your ${seo.many}.`)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({ variant: "outline", size: "lg" })}
              >
                Ask about {seo.many} on WhatsApp
              </a>
            </div>
          </Container>
        </Section>
      )}
    </>
  );
}
