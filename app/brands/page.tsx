import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, Container, Section, SectionHeader } from "@/components/ui";
import { JsonLd } from "@/components/price-list";
import { getBrandsWithCounts } from "@/lib/catalogue";
import { SHARE_IMAGE, breadcrumbLd, clip, pageTitle } from "@/lib/seo/structured";
import { SITE } from "@/lib/site";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const brands = await getBrandsWithCounts();
  const top = [...brands].sort((a, b) => b._count.products - a._count.products).slice(0, 4).map((b) => b.name);
  return {
    title: pageTitle(`Solar Brands: ${top.join(", ")} and More`),
    description: clip(
      `${brands.length} solar brands with current prices in naira: ${top.join(", ")} and more. Inverters, lithium batteries, panels and street lights from ${SITE.shortName}, Alaba, Lagos.`,
    ),
    alternates: { canonical: "/brands" },
    openGraph: { title: "Solar brands we sell", url: "/brands", images: [SHARE_IMAGE] },
  };
}

export default async function BrandsPage() {
  const brands = await getBrandsWithCounts();
  return (
    <>
      <JsonLd data={[breadcrumbLd([["Brands", "/brands"]])]} />
      <Section tone="page" className="py-10 sm:py-14">
        <Container>
          <SectionHeader
            as="h1"
            eyebrow="Brands"
            title="Solar brands we sell"
            lead="Every brand on our shelves, with how many models we stock. Tap a brand for its prices."
          />
          <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {brands.map((b) => (
              <li key={b.id}>
                <Card interactive className="h-full">
                  <CardBody className="p-4 sm:p-5">
                    <h2 className="text-subtitle">
                      <Link href={`/brands/${b.slug}`} className="after:absolute after:inset-0">
                        {b.name}
                      </Link>
                    </h2>
                    <p className="numeric mt-1 text-sm text-muted">
                      {b._count.products} {b._count.products === 1 ? "product" : "products"}
                    </p>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>
        </Container>
      </Section>
    </>
  );
}
