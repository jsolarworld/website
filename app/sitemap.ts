import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { groupBySize, MIN_BRAND_PRODUCTS_INDEXED, sizeDimension } from "@/lib/seo/sizes";
import { SITE } from "@/lib/site";

export const revalidate = 3600;

/**
 * Every indexable public page. Left out on purpose: categories with nothing on the shelf (noindex), brands
 * with fewer than two products (noindex), sizes without their own page (404), cart, checkout, orders and admin.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories, brands, services, posts] = await Promise.all([
    db.product.findMany({
      where: { status: "PUBLISHED" },
      select: {
        slug: true,
        updatedAt: true,
        specs: true,
        categoryId: true,
        brandId: true,
        media: { where: { kind: "IMAGE" }, orderBy: { sortOrder: "asc" }, take: 3, select: { url: true } },
      },
    }),
    db.category.findMany({ select: { id: true, slug: true } }),
    db.brand.findMany({ select: { id: true, slug: true } }),
    db.service.findMany({ where: { published: true }, select: { slug: true } }),
    db.post.findMany({ where: { status: "PUBLISHED", publishedAt: { lte: new Date() } }, select: { slug: true, updatedAt: true } }),
  ]);
  const at = (path: string) => `${SITE.url}${path}`;
  const newest = (items: { updatedAt: Date }[]) =>
    items.reduce<Date | undefined>((m, p) => (!m || p.updatedAt > m ? p.updatedAt : m), undefined);

  const categoryEntries = categories.flatMap((c) => {
    const inCategory = products.filter((p) => p.categoryId === c.id);
    if (inCategory.length === 0) return [];
    const dim = sizeDimension(c.slug);
    const sizes = dim ? groupBySize(inCategory, dim).filter((g) => g.hasPage) : [];
    return [
      { url: at(`/categories/${c.slug}`), lastModified: newest(inCategory) },
      ...sizes.map((g) => ({ url: at(`/categories/${c.slug}/${g.slug}`), lastModified: newest(g.products) })),
    ];
  });

  const brandEntries = brands.flatMap((b) => {
    const ofBrand = products.filter((p) => p.brandId === b.id);
    return ofBrand.length >= MIN_BRAND_PRODUCTS_INDEXED ? [{ url: at(`/brands/${b.slug}`), lastModified: newest(ofBrand) }] : [];
  });

  return [
    { url: at("/"), lastModified: newest(products) },
    { url: at("/products"), lastModified: newest(products) },
    ...categoryEntries,
    { url: at("/brands") },
    ...brandEntries,
    { url: at("/solar-quote") },
    { url: at("/about") },
    { url: at("/services") },
    ...services.map((s) => ({ url: at(`/services/${s.slug}`) })),
    { url: at("/blog") },
    ...posts.map((p) => ({ url: at(`/blog/${p.slug}`), lastModified: p.updatedAt })),
    { url: at("/track-order") },
    { url: at("/delivery") },
    { url: at("/returns-and-warranty") },
    { url: at("/terms") },
    { url: at("/privacy") },
    // Product photos as image entries, so they can show in Google Images with the product page behind them.
    ...products.map((p) => ({
      url: at(`/products/${p.slug}`),
      lastModified: p.updatedAt,
      images: p.media.length > 0 ? p.media.map((m) => m.url) : undefined,
    })),
  ];
}
