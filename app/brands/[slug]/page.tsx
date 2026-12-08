import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, Section, SectionHeader, buttonClass } from "@/components/ui";
import { FaqList, JsonLd } from "@/components/price-list";
import { ProductCard } from "@/components/product-card";
import { effectivePrice, getBrand, getBrandProducts, type ProductCardData } from "@/lib/catalogue";
import { priceAnswer, rangeText, unpricedNote } from "@/lib/seo/answers";
import { categorySeo, SHOP_FAQS } from "@/lib/seo/categories";
import { MIN_BRAND_PRODUCTS_INDEXED } from "@/lib/seo/sizes";
import { SHARE_IMAGE, breadcrumbLd, clip, collectionLd, faqLd, monthLabel, pageTitle } from "@/lib/seo/structured";
import { SITE, whatsappLink } from "@/lib/site";

/**
 * One brand's products with prices ("Felicity prices in Nigeria"), grouped by category. Only facts from
 * the catalogue: nothing about the brand itself (country, history, quality), which we have not verified.
 * A brand with one product is noindex (its product page is the better result); with none, 404.
 */

export const revalidate = 60;

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  const brand = await getBrand(slug);
  if (!brand) return null;
  const products = await getBrandProducts(brand.id);
  if (products.length === 0) return null;
  const groups: { category: ProductCardData["category"]; products: ProductCardData[] }[] = [];
  for (const p of products) {
    const g = groups.find((x) => x.category.id === p.categoryId);
    if (g) g.products.push(p);
    else groups.push({ category: p.category, products: [p] });
  }
  const month = monthLabel();
  const sections = groups.map((g) => {
    const seo = categorySeo(g.category.slug, g.category.name);
    const items = g.products.map((p) => ({ name: p.name, price: effectivePrice(p) }));
    return { ...g, seo, items, range: rangeText(items) };
  });
  const faqs = [
    ...sections.flatMap((s) => {
      const qa = priceAnswer(`${brand.name} ${s.seo.one}`, `${brand.name} ${s.seo.many}`, s.items, month);
      return qa ? [qa] : [];
    }),
    ...SHOP_FAQS,
  ];
  return { brand, products, sections, month, faqs };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load((await params).slug);
  if (!d) return {};
  const { brand, products, sections, month } = d;
  const kinds = sections.map((s) => s.seo.many).slice(0, 3).join(", ");
  return {
    title: pageTitle(`${brand.name} Prices in Nigeria (${month})`),
    description: clip(
      `${products.length} ${brand.name} products with current prices: ${kinds}. Sold by ${SITE.shortName}, Alaba International Market, Lagos, with delivery anywhere in Nigeria.`,
    ),
    alternates: { canonical: `/brands/${brand.slug}` },
    openGraph: { title: `${brand.name} prices in Nigeria`, url: `/brands/${brand.slug}`, images: [SHARE_IMAGE] },
    ...(products.length < MIN_BRAND_PRODUCTS_INDEXED ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function BrandPage({ params }: Props) {
  const d = await load((await params).slug);
  if (!d) notFound();
  const { brand, products, sections, month, faqs } = d;
  const path = `/brands/${brand.slug}`;
  const title = `${brand.name} prices in Nigeria`;

  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd([
            ["Brands", "/brands"],
            [brand.name, path],
          ]),
          collectionLd(title, path, `${brand.name} products at ${SITE.shortName}, with current prices.`, products),
          faqLd(faqs),
        ]}
      />
      <Section tone="page" className="py-10 sm:py-14">
        <Container>
          <nav aria-label="Breadcrumb" className="text-sm text-muted">
            <Link href="/brands" className="hover:text-strong">Brands</Link>
            {" / "}
            <span>{brand.name}</span>
          </nav>
          <SectionHeader as="h1" className="mt-4" eyebrow={`Current prices, ${month}`} title={title} />
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
            {products.length} {brand.name} {products.length === 1 ? "product" : "products"} at {SITE.shortName}:{" "}
            {sections.map((s, i) => (
              <span key={s.category.id}>
                {i > 0 && (i === sections.length - 1 ? " and " : ", ")}
                <a href={`#${s.category.slug}`} className="text-strong underline-offset-2 hover:underline">
                  {s.products.length} {s.products.length === 1 ? s.seo.one : s.seo.many}
                </a>
              </span>
            ))}
            . Prices are in naira with no VAT added.
          </p>

          <div className="mt-10 space-y-14">
            {sections.map((s) => (
              <section key={s.category.id} id={s.category.slug} className="scroll-mt-24">
                <h2 className="text-title">
                  {brand.name} {s.seo.many}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {s.products.length} {s.products.length === 1 ? "model" : "models"}
                  {s.range ? `, ${s.range}` : ""}.{unpricedNote(s.items)}{" "}
                  <Link href={`/categories/${s.category.slug}`} className="text-strong underline-offset-2 hover:underline">
                    Compare all {s.seo.many}
                  </Link>
                </p>
                <ul className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {s.products.map((p) => (
                    <li key={p.id}>
                      <ProductCard product={p} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Container>
      </Section>

      <Section tone="surface" className="border-t border-line py-12 sm:py-16">
        <Container className="space-y-10">
          <FaqList title={`Questions about ${brand.name} prices`} items={faqs} />
          <div className="flex flex-wrap gap-3">
            <Link href="/brands" className={buttonClass({ variant: "outline", size: "lg" })}>
              All brands
            </Link>
            <a
              href={whatsappLink(`Hello ${SITE.shortName}, I want to ask about ${brand.name} products.`)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "lg" })}
            >
              Ask about {brand.name} on WhatsApp
            </a>
          </div>
        </Container>
      </Section>
    </>
  );
}
