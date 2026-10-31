import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Badge, Button, Card, CardBody, Container, Eyebrow, Input, Notice, Price, Section, SpecList, buttonClass } from "@/components/ui";
import { addToCart } from "@/app/cart/actions";
import { ProductGallery } from "@/components/product-gallery";
import { effectivePrice, getProduct, orderMode, stockStatus } from "@/lib/catalogue";
import { db } from "@/lib/db";
import { coverOf } from "@/lib/media";
import { SITE, formatNaira, jsonLd, whatsappLink } from "@/lib/site";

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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return {};
  const image = coverOf(p.media)?.url;
  const price = effectivePrice(p);
  return {
    title: p.seoTitle ?? p.name,
    description:
      p.seoDescription ??
      `${p.name}${price != null ? ` at ${formatNaira(price)}` : ""}. ${p.warranty ? `${p.warranty}. ` : ""}Sold and installed by J Solar World, Alaba International Market, Lagos.`,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { type: "website", title: p.name, images: image ? [image] : undefined },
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
  const specs = (p.specs ?? {}) as Record<string, string | number>;
  const template = (p.category.specTemplate ?? []) as unknown as SpecField[];
  const specRows = template
    .filter((f) => specs[f.key] != null && specs[f.key] !== "")
    .map((f) => ({ label: f.label, value: f.unit ? `${specs[f.key]} ${f.unit}` : String(specs[f.key]) }));
  if (p.brand) specRows.unshift({ label: "Brand", value: p.brand.name });
  if (p.sku) specRows.push({ label: "SKU", value: p.sku });

  const url = `${SITE.url}/products/${p.slug}`;
  // On the shelf ("now"), or priced and available on request ("request": staff confirm it before the customer pays).
  const mode = orderMode(p);
  const purchasable = mode !== null;
  const photos = p.media.filter((m) => m.kind === "IMAGE").map((m) => m.url);
  const structured = [
    // Google treats a Product without an offer (and an offer without a price) as an error, so a
    // "price on request" product gets only the breadcrumb.
    ...(price != null
      ? [
          {
            "@context": "https://schema.org",
            "@type": "Product",
            name: p.name,
            description: p.description ?? undefined,
            sku: p.sku ?? undefined,
            brand: p.brand ? { "@type": "Brand", name: p.brand.name } : undefined,
            image: photos.length > 0 ? photos : undefined,
            offers: {
              "@type": "Offer",
              url,
              priceCurrency: "NGN",
              price,
              availability: AVAILABILITY[status.key],
              seller: { "@type": "Organization", name: SITE.name },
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
        { "@type": "ListItem", position: 3, name: p.name, item: url },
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
        </nav>

        <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <ProductGallery media={p.media.map((m) => ({ kind: m.kind, url: m.url, alt: m.alt }))} name={p.name} />

          <div>
            {p.brand && <Eyebrow>{p.brand.name}</Eyebrow>}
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
          </div>
        </div>
      </Container>
    </Section>
  );
}
