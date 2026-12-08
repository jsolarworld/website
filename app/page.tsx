import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, Container, Eyebrow, Rule, Section, SectionHeader, buttonClass } from "@/components/ui";
import { CategoryArt } from "@/components/category-art";
import { HeroVideo } from "@/components/hero-video";
import { ProductCard } from "@/components/product-card";
import { getBrandsWithCounts, getCategories, getFeaturedProducts } from "@/lib/catalogue";
import { MIN_BRAND_PRODUCTS_INDEXED } from "@/lib/seo/sizes";
import { SITE, jsonLd, localBusiness, telLink, website, whatsappLink } from "@/lib/site";

export const revalidate = 60;

// Title and description come from the root layout; the canonical must be set per page (a layout one would apply to every page).
export const metadata: Metadata = {
  // The words people search for a shop like this, then the name (the layout's default title is the slogan).
  title: { absolute: `${SITE.shortName}: Inverters, Batteries & Solar Panels, Alaba Lagos` },
  alternates: { canonical: "/" },
};

const STEPS = [
  { n: "01", title: "List your appliances", body: "Tell us what you want to power: fans, TV, fridge, AC. Takes two minutes." },
  { n: "02", title: "Get a recommended system", body: "We size the inverter, batteries and panels and show you priced options." },
  { n: "03", title: "Buy or book installation", body: "Order online or collect in Alaba. Our engineers install and support you after." },
];

export default async function Home() {
  const [categories, featured, allBrands] = await Promise.all([getCategories(), getFeaturedProducts(8), getBrandsWithCounts()]);
  // The brands with a page worth landing on, most stocked first.
  const brands = allBrands.filter((b) => b._count.products >= MIN_BRAND_PRODUCTS_INDEXED).sort((a, b) => b._count.products - a._count.products);

  return (
    <>
      {/* The shop and the site, with the ids every other page's structured data points at. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(localBusiness) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(website) }} />

      <section className="relative isolate overflow-hidden bg-chassis text-on-chassis">
        <HeroVideo />
        <div aria-hidden className="sun-bloom-dark pointer-events-none absolute inset-0" />
        <Container className="relative py-20 sm:py-28">
          <Eyebrow className="text-solar-400">{SITE.slogan}</Eyebrow>
          <h1 className="mt-4 max-w-3xl text-display-1 text-white">
            Power that stays on. Sized to your home.
          </h1>
          <Rule className="mt-7" />
          {/* Full-strength text, not the muted tone: the video behind the wash has bright scenes. */}
          <p className="mt-6 max-w-xl text-base leading-relaxed text-on-chassis">
            Inverters, lithium and tubular batteries, solar panels, street lights and complete systems, sold and
            installed from Alaba International Market, Lagos. We deliver to all 36 states.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/solar-quote" className={buttonClass({ variant: "primary", size: "lg" })}>
              Get a free solar quote
            </Link>
            <Link
              href="/products"
              className={buttonClass({
                variant: "outline",
                size: "lg",
                className: "border-line-on-chassis bg-transparent text-white hover:border-white/40 hover:bg-white/10 hover:text-white",
              })}
            >
              Shop products
            </Link>
          </div>
        </Container>
      </section>

      {categories.length > 0 && (
        <Section tone="page">
          <Container>
            <SectionHeader eyebrow="Shop by type" title="Everything for a working solar system" />
            <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {categories.map((c) => (
                <li key={c.id}>
                  <Card interactive className="h-full overflow-hidden">
                    <CategoryArt slug={c.slug} className="h-20 sm:h-28" />
                    <CardBody className="p-4 sm:p-5">
                      <h3 className="text-subtitle">
                        <Link href={`/categories/${c.slug}`} className="after:absolute after:inset-0">
                          {c.name}
                        </Link>
                      </h3>
                    </CardBody>
                  </Card>
                </li>
              ))}
            </ul>
            {brands.length > 0 && (
              <div className="mt-8 flex flex-wrap items-center gap-2">
                <span className="mr-1 text-sm text-muted">Shop by brand:</span>
                {brands.map((b) => (
                  <Link
                    key={b.id}
                    href={`/brands/${b.slug}`}
                    className="inline-block rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-strong hover:border-navy-600"
                  >
                    {b.name}
                  </Link>
                ))}
                <Link href="/brands" className="px-2 text-sm font-medium text-strong underline-offset-2 hover:underline">
                  All brands
                </Link>
              </div>
            )}
          </Container>
        </Section>
      )}

      {featured.length > 0 && (
        <Section tone="sunken">
          <Container>
            <SectionHeader
              eyebrow="Featured"
              title="Popular right now"
              action={<Link href="/products" className={buttonClass({ variant: "outline" })}>All products</Link>}
            />
            <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {featured.map((p) => (
                <li key={p.id}>
                  <ProductCard product={p} />
                </li>
              ))}
            </ul>
          </Container>
        </Section>
      )}

      <Section tone="surface">
        <Container>
          <SectionHeader eyebrow="How it works" title="Not sure what you need? We'll size it for you." />
          <ol className="mt-8 grid gap-6 sm:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n}>
                <p className="font-display text-display-3 text-solar-600 numeric">{s.n}</p>
                <h3 className="mt-2 text-subtitle">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </Section>

      <Section tone="chassis">
        <Container className="grid gap-8 lg:grid-cols-2 lg:items-center">
          <div>
            <Eyebrow className="text-solar-400">Visit us</Eyebrow>
            <h2 className="mt-2.5 text-display-3 text-white">Find us at Alaba International Market</h2>
            <address className="mt-4 text-base not-italic leading-relaxed">{SITE.address}</address>
            <p className="mt-1 text-sm text-on-chassis-muted">{SITE.hours}</p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <a
              href={telLink(SITE.phones[0])}
              className={buttonClass({ variant: "outline", size: "lg", className: "border-line-on-chassis bg-transparent text-white hover:bg-white/10 hover:text-white" })}
            >
              Call {SITE.phones[0]}
            </a>
            <a
              href={whatsappLink(`Hello ${SITE.shortName}, where exactly is your shop?`)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "lg", className: "border-line-on-chassis bg-transparent text-white hover:bg-white/10 hover:text-white" })}
            >
              Get directions on WhatsApp
            </a>
          </div>
        </Container>
      </Section>
    </>
  );
}
