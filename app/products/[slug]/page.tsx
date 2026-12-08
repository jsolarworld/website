import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Badge, Button, Card, CardBody, Container, Eyebrow, Input, Notice, Price, Section, SpecList, buttonClass } from "@/components/ui";
import { addToCart } from "@/app/cart/actions";
import { ProductCard } from "@/components/product-card";
import { ProductGallery } from "@/components/product-gallery";
import { effectivePrice, getProduct, getRelatedProducts, orderMode, stockStatus } from "@/lib/catalogue";
import { db } from "@/lib/db";
import { coverOf } from "@/lib/media";
import { categorySeo, sentenceCase } from "@/lib/seo/categories";
import { formatSize, sizeDimension, sizeOf, sizeSlug } from "@/lib/seo/sizes";
import { SHARE_IMAGE, clip, monthLabel, pageTitle } from "@/lib/seo/structured";
import { SITE, businessRef, formatNaira, jsonLd, whatsappLink } from "@/lib/site";

export const revalidate = 60;

type Props = { params: Promise<{ slug: string }> };

const TONE = { in: "positive", low: "warning", out: "danger", request: "neutral" } as const;
const AVAILABILITY = {
  in: "https://schema.org/InStock",
  low: "https://schema.org/LimitedAvailability",
  out: "https://schema.org/OutOfStock",
  request: "https://schema.org/PreOrder",
} as const;

interface SpecField {
  key: string;
  label: string;
  unit?: string;
}

/** The product's filled-in specifications, in the category template's order, with units. */
function specRowsOf(p: NonNullable<Awaited<ReturnType<typeof getProduct>>>) {
  const specs = (p.specs ?? {}) as Record<string, string | number>;
  const template = (p.category.specTemplate ?? []) as unknown as SpecField[];
  return template
    .filter((f) => specs[f.key] != null && specs[f.key] !== "")
    .map((f) => ({ label: f.label, value: f.unit ? `${specs[f.key]} ${f.unit}` : String(specs[f.key]) }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return {};
  const image = coverOf(p.media)?.url;
  const price = effectivePrice(p);
  const status = stockStatus(p);
  // Searchers type "<product> price in Nigeria"; a product with no price yet says where to buy it instead.
  const title = p.seoTitle ?? pageTitle(price != null ? `${p.name} Price in Nigeria` : `${p.name} in Lagos, Nigeria`);
  const specs = specRowsOf(p)
    .slice(0, 3)
    .map((r) => `${r.label} ${r.value}`)
    .join(", ");
  const description =
    p.seoDescription ??
    clip(
      `${p.name}: ${price != null ? `${formatNaira(price)}, ${status.label.toLowerCase()}` : "price on request"}${specs ? `. ${specs}` : ""}. ` +
        `Buy from ${SITE.shortName}, Alaba International Market, Lagos; delivery to all 36 states.`,
    );
  return {
    title,
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { type: "website", title: p.name, url: `/products/${p.slug}`, images: image ? [image] : [SHARE_IMAGE] },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) {
    // A renamed product keeps its old link working (PRD SEO-03).
    const moved = await db.redirect.findUnique({ where: { fromPath: `/products/${slug}` } });
    if (moved) permanentRedirect(moved.toPath);
    notFound();
  }

  const status = stockStatus(p);
  // No price set yet: the page says "Price on request" and sends the customer to WhatsApp.
  const price = effectivePrice(p);
  const was = price != null && p.priceNgn != null && price < p.priceNgn ? p.priceNgn : null;
  const specRows = specRowsOf(p);
  if (p.brand) specRows.unshift({ label: "Brand", value: p.brand.name });
  if (p.sku) specRows.push({ label: "SKU", value: p.sku });

  const url = `${SITE.url}/products/${p.slug}`;
  // On the shelf ("now"), or priced and available on request ("request": staff confirm it before the customer pays).
  const mode = orderMode(p);
  const purchasable = mode !== null;
  const photos = p.media.filter((m) => m.kind === "IMAGE").map((m) => m.url);
  const seo = categorySeo(p.category.slug, p.category.name);
  const month = monthLabel();
  const related = await getRelatedProducts(p);
  // The size page ("10kVA inverters") exists when another product shares this one's size (lib/seo/sizes.ts).
  const dim = sizeDimension(p.category.slug);
  const size = dim ? sizeOf(p.specs, dim) : null;
  const sizeLink =
    dim && size != null && related.sameSizeCount >= 1
      ? { href: `/categories/${p.category.slug}/${sizeSlug(size, dim.unit)}`, label: formatSize(size, dim.unit) }
      : null;
  // Answers built from the product and the owner's verified facts only (CLAUDE.md), for buyers and AI answers alike.
  const questions = [
    {
      q: `How much is the ${p.name} in Nigeria?`,
      a:
        price != null
          ? `${formatNaira(price)} at ${SITE.shortName} in ${month}, with no VAT added${was != null ? ` (down from ${formatNaira(was)})` : ""}. The price is locked once your payment is confirmed.`
          : `Message us on WhatsApp or call ${SITE.phones[0]} and we will send you today's price.`,
    },
    {
      q: "Is it in stock, and where can I buy it?",
      a: `${status.label}. Order online, or collect it from our shop at ${SITE.address} (${SITE.hours.replace(/\.$/, "")}).`,
    },
    {
      q: "Do you deliver outside Lagos?",
      a: "Yes, to all 36 states. Transport is paid by the buyer, and we agree the cost with you on WhatsApp before anything is sent.",
    },
    ...(p.warranty
      ? [{ q: "What warranty does it have?", a: `${p.warranty}. Misuse, unauthorised modification or bad installation may void it.` }]
      : seo.warranty
        ? [{ q: "What warranty does it have?", a: `Our ${seo.many} carry a warranty of ${seo.warranty}, depending on the model; we confirm the cover for this one when you order.` }]
        : []),
    ...(seo.systemPart
      ? [
          {
            q: "Can you install it?",
            a: "We install complete solar systems (inverter, batteries and solar panels together), and our engineers confirm the design with you first. Get a free quote to see the system your appliances need.",
          },
        ]
      : []),
  ];
  const structured = [
    // Google treats a Product without an offer (and an offer without a price) as an error, so a
    // "price on request" product gets only the breadcrumb.
    ...(price != null
      ? [
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "@id": `${url}#product`,
            url,
            name: p.name,
            description: p.description ?? undefined,
            sku: p.sku ?? undefined,
            category: p.category.name,
            brand: p.brand ? { "@type": "Brand", name: p.brand.name } : undefined,
            image: photos.length > 0 ? photos : undefined,
            // The specifications shown on the page, as name/value pairs that Google and AI tools can read.
            additionalProperty: specRows.length > 0 ? specRows.map((r) => ({ "@type": "PropertyValue", name: r.label, value: r.value })) : undefined,
            offers: {
              "@type": "Offer",
              url,
              priceCurrency: "NGN",
              price,
              availability: AVAILABILITY[status.key],
              itemCondition: "https://schema.org/NewCondition",
              seller: businessRef,
            },
          },
        ]
      : []),
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Products", item: `${SITE.url}/products` },
        { "@type": "ListItem", position: 2, name: p.category.name, item: `${SITE.url}/categories/${p.category.slug}` },
        ...(sizeLink ? [{ "@type": "ListItem", position: 3, name: sizeLink.label, item: `${SITE.url}${sizeLink.href}` }] : []),
        { "@type": "ListItem", position: sizeLink ? 4 : 3, name: p.name, item: url },
      ],
    },
  ];

  return (
    <Section tone="page" className="py-8 sm:py-12">
      {structured.map((d, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(d) }} />
      ))}
      <Container>
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href="/products" className="hover:text-strong">Products</Link>
          {" / "}
          <Link href={`/categories/${p.category.slug}`} className="hover:text-strong">{p.category.name}</Link>
          {sizeLink && (
            <>
              {" / "}
              <Link href={sizeLink.href} className="hover:text-strong">{sizeLink.label}</Link>
            </>
          )}
        </nav>

        <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <ProductGallery media={p.media.map((m) => ({ kind: m.kind, url: m.url, alt: m.alt }))} name={p.name} />

          <div>
            {p.brand && (
              <Eyebrow>
                <Link href={`/brands/${p.brand.slug}`} className="hover:underline">
                  {p.brand.name}
                </Link>
              </Eyebrow>
            )}
            <h1 className="mt-2 text-display-3">{p.name}</h1>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {price != null ? <Price amount={price} was={was} size="xl" /> : <p className="font-display text-display-3 text-strong">Price on request</p>}
              <Badge tone={TONE[status.key]} dot>{status.label}</Badge>
            </div>
            <p className="mt-2 text-sm text-muted">
              {price != null
                ? "Price in naira, no VAT added. It is locked once your payment is confirmed."
                : "Message us and we will send you today's price. No VAT is added."}
            </p>

            {purchasable ? (
              <div className="mt-6 space-y-3">
                <form action={addToCart} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="productId" value={p.id} />
                  <label className="text-xs text-muted">
                    Quantity
                    <Input type="number" name="quantity" min={1} max={mode === "now" ? Math.min(p.stock, 99) : 99} defaultValue={1} className="mt-1 h-12 w-24" />
                  </label>
                  <Button type="submit" variant="primary" size="lg">
                    Add to cart
                  </Button>
                </form>
                {mode === "request" && (
                  <p className="text-sm text-muted">Available on request: order it online and we confirm availability and today&apos;s price before you pay anything.</p>
                )}
                <div className="flex flex-wrap gap-3">
                  <a
                    className={buttonClass({ variant: "outline" })}
                    href={whatsappLink(`Hello ${SITE.shortName}, I have a question about: ${p.name} (${url})`)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ask on WhatsApp
                  </a>
                  <Link href="/solar-quote" className={buttonClass({ variant: "outline" })}>
                    Not sure it fits? Get a quote
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  className={buttonClass({ variant: "primary", size: "lg" })}
                  href={whatsappLink(
                    price == null ? `Hello ${SITE.shortName}, please what is the price of: ${p.name} (${url})` : `Hello ${SITE.shortName}, I want to order: ${p.name} (${url})`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {status.key === "out" ? "Ask when it's back" : price == null ? "Ask the price on WhatsApp" : "Order on WhatsApp"}
                </a>
                <Link href="/solar-quote" className={buttonClass({ variant: "outline", size: "lg" })}>
                  Not sure it fits? Get a quote
                </Link>
              </div>
            )}

            {p.description && <p className="mt-8 leading-relaxed">{p.description}</p>}

            {p.packageSpec && p.components.length > 0 && (
              <Card className="mt-8">
                <CardBody>
                  <Eyebrow>What&apos;s in this package</Eyebrow>
                  <ul className="mt-3 space-y-2 text-sm">
                    {p.components.map((c) => (
                      <li key={c.id} className="flex justify-between gap-4">
                        <Link href={`/products/${c.component.slug}`} className="hover:underline">{c.component.name}</Link>
                        <span className="numeric text-muted">× {c.quantity}</span>
                      </li>
                    ))}
                  </ul>
                  {p.packageSpec.whatItCanPower && (
                    <p className="mt-4 text-sm text-muted">Can power: {p.packageSpec.whatItCanPower}</p>
                  )}
                </CardBody>
              </Card>
            )}

            {specRows.length > 0 && (
              <div className="mt-8">
                <Eyebrow>Specifications</Eyebrow>
                <SpecList items={specRows} className="mt-3" />
                {p.datasheetUrl && (
                  <a href={p.datasheetUrl} className={buttonClass({ variant: "link" })} target="_blank" rel="noopener noreferrer">
                    Download datasheet
                  </a>
                )}
              </div>
            )}

            <div className="mt-8 space-y-3">
              {p.warranty && <Notice tone="info" title="Warranty">{p.warranty}. Misuse, unauthorised modification or bad installation may void it.</Notice>}
              <Notice title="Delivery">
                We deliver to all 36 states; transport is paid by the buyer unless quoted otherwise. Or collect from our shop at {SITE.address}.
              </Notice>
            </div>

            <section className="mt-10">
              <h2 className="text-title">Questions about this product</h2>
              <dl className="mt-4 space-y-4">
                {questions.map((x) => (
                  <div key={x.q}>
                    <dt className="font-medium text-strong">{x.q}</dt>
                    <dd className="mt-1 text-sm leading-relaxed text-muted">{x.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {related.products.length > 0 && (
          <section className="mt-16">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-title">More {seo.many}</h2>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {sizeLink && (
                  <Link href={sizeLink.href} className="font-medium text-strong underline-offset-2 hover:underline">
                    All {sizeLink.label} {seo.many}
                  </Link>
                )}
                {p.brand && (
                  <Link href={`/brands/${p.brand.slug}`} className="font-medium text-strong underline-offset-2 hover:underline">
                    All {p.brand.name} products
                  </Link>
                )}
                <Link href={`/categories/${p.category.slug}#price-list`} className="font-medium text-strong underline-offset-2 hover:underline">
                  {sentenceCase(seo.one)} price list
                </Link>
              </div>
            </div>
            <ul className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {related.products.map((r) => (
                <li key={r.id}>
                  <ProductCard product={r} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </Container>
    </Section>
  );
}
