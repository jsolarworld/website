import { cache } from "react";
import { db } from "./db";
import { sizeDimension, sizeOf } from "./seo/sizes";
import type { Prisma } from "../generated/prisma/client";

export const PAGE_SIZE = 24;

// Products with no price yet always come after the priced ones, whichever way the list is sorted.
export const SORTS = {
  newest: { label: "Newest", orderBy: { createdAt: "desc" } },
  "price-asc": { label: "Price: low to high", orderBy: { priceNgn: { sort: "asc", nulls: "last" } } },
  "price-desc": { label: "Price: high to low", orderBy: { priceNgn: { sort: "desc", nulls: "last" } } },
} as const satisfies Record<string, { label: string; orderBy: Prisma.ProductOrderByWithRelationInput }>;
export type SortKey = keyof typeof SORTS;

const cardInclude = {
  brand: true,
  category: true,
  // A few, not one: the card falls back to a video's still frame and shows a second photo on hover.
  media: { orderBy: { sortOrder: "asc" }, take: 4 },
} satisfies Prisma.ProductInclude;

export type ProductCardData = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

export const getCategories = () => db.category.findMany({ orderBy: { sortOrder: "asc" } });
/** Brands a shopper can filter by: only those with something on the shelf. */
export const getBrands = () => db.brand.findMany({ where: { products: { some: { status: "PUBLISHED" } } }, orderBy: { name: "asc" } });

export const getFeaturedProducts = (limit = 8) =>
  db.product.findMany({
    where: { status: "PUBLISHED", featured: true },
    include: cardInclude,
    take: limit,
    orderBy: { updatedAt: "desc" },
  });

export interface ListParams {
  category?: string;
  brand?: string;
  q?: string;
  sort?: SortKey;
  page?: number;
}

export async function listProducts({ category, brand, q, sort = "newest", page = 1 }: ListParams) {
  const where: Prisma.ProductWhereInput = {
    status: "PUBLISHED",
    ...(category && { category: { slug: category } }),
    ...(brand && { brand: { slug: brand } }),
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
        { brand: { name: { contains: q, mode: "insensitive" } } },
      ],
    }),
  };
  const [items, total] = await Promise.all([
    db.product.findMany({
      where,
      include: cardInclude,
      orderBy: SORTS[sort].orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.product.count({ where }),
  ]);
  return { items, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

// cache(): generateMetadata and the page both ask for the same product in one request.
export const getProduct = cache((slug: string) =>
  db.product.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      brand: true,
      category: true,
      media: { orderBy: { sortOrder: "asc" } },
      packageSpec: true,
      components: { include: { component: true } },
    },
  }),
);

export const getCategory = cache((slug: string) => db.category.findUnique({ where: { slug } }));

const publishedCount = { _count: { select: { products: { where: { status: "PUBLISHED" } } } } } satisfies Prisma.CategoryInclude;

/** Categories with something on the shelf, with how many (footer, sitemap, llms.txt, brand pages). */
export const getActiveCategories = cache(() =>
  db.category.findMany({ where: { products: { some: { status: "PUBLISHED" } } }, orderBy: { sortOrder: "asc" }, include: publishedCount }),
);

/**
 * Every published product in a category, cheapest first, for the category's price list and its size pages.
 * Not paginated: a category holds tens of products, and the price list is meant to show them all.
 */
export const getCategoryProducts = cache((categoryId: string) =>
  db.product.findMany({
    where: { status: "PUBLISHED", categoryId },
    include: cardInclude,
    orderBy: [{ priceNgn: { sort: "asc", nulls: "last" } }, { name: "asc" }],
  }),
);

/** Brands with something on the shelf, with how many. */
export const getBrandsWithCounts = cache(() =>
  db.brand.findMany({
    where: { products: { some: { status: "PUBLISHED" } } },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: { where: { status: "PUBLISHED" } } } } },
  }),
);

export const getBrand = cache((slug: string) => db.brand.findUnique({ where: { slug } }));

/** A brand's published products, grouped by the categories' own order, cheapest first within each. */
export const getBrandProducts = cache((brandId: string) =>
  db.product.findMany({
    where: { status: "PUBLISHED", brandId },
    include: cardInclude,
    orderBy: [{ category: { sortOrder: "asc" } }, { priceNgn: { sort: "asc", nulls: "last" } }, { name: "asc" }],
  }),
);

/**
 * Products to show beside one: same category; the same size first, then the same brand, then the
 * nearest price. Also says how many others share its size, so the page can link to the size page.
 */
export async function getRelatedProducts(
  p: { id: string; categoryId: string; brandId: string | null; specs: unknown; priceNgn: number | null; salePriceNgn: number | null; category: { slug: string } },
  limit = 4,
) {
  const peers = await db.product.findMany({
    where: { status: "PUBLISHED", categoryId: p.categoryId, NOT: { id: p.id } },
    select: { id: true, brandId: true, specs: true, priceNgn: true, salePriceNgn: true },
  });
  const dim = sizeDimension(p.category.slug);
  const size = dim ? sizeOf(p.specs, dim) : null;
  const price = effectivePrice(p);
  const sameSize = (x: { specs: unknown }) => size != null && dim != null && sizeOf(x.specs, dim) === size;
  const distance = (x: { priceNgn: number | null; salePriceNgn: number | null }) => {
    const other = effectivePrice(x);
    return price == null || other == null ? Number.MAX_SAFE_INTEGER : Math.abs(other - price);
  };
  const ranked = peers
    .map((x) => ({ id: x.id, size: sameSize(x) ? 0 : 1, brand: p.brandId && x.brandId === p.brandId ? 0 : 1, distance: distance(x) }))
    .sort((a, b) => a.size - b.size || a.brand - b.brand || a.distance - b.distance)
    .slice(0, limit)
    .map((x) => x.id);
  const cards = await db.product.findMany({ where: { id: { in: ranked } }, include: cardInclude });
  return {
    products: ranked.map((id) => cards.find((c) => c.id === id)!).filter(Boolean),
    sameSizeCount: peers.filter(sameSize).length,
  };
}

export function stockStatus(p: { stock: number; lowStockThreshold: number; availableOnRequest: boolean }) {
  if (p.availableOnRequest) return { key: "request", label: "Available on request" } as const;
  if (p.stock <= 0) return { key: "out", label: "Out of stock" } as const;
  if (p.stock <= p.lowStockThreshold) return { key: "low", label: "Low stock" } as const;
  return { key: "in", label: "In stock" } as const;
}

/** What the customer pays (the sale price when there is one), or null when no price has been set yet. */
export const effectivePrice = (p: { priceNgn: number | null; salePriceNgn: number | null }) => (p.priceNgn == null ? null : (p.salePriceNgn ?? p.priceNgn));

type Orderable = { priceNgn: number | null; stock: number; availableOnRequest: boolean };

/**
 * How a product can be ordered online, or null when it cannot (no price yet, or out of stock):
 * "now" = on the shelf, the customer pays straight away; "request" = "available on request", so staff confirm
 * availability and price before the customer pays. The one rule behind every "Add to cart".
 */
export function orderMode(p: Orderable, quantity = 1): "now" | "request" | null {
  if (p.priceNgn == null) return null;
  if (p.availableOnRequest) return "request";
  return p.stock >= quantity ? "now" : null;
}

/** On the shelf and priced: the customer can pay for it straight away. */
export const canBuyOnline = (p: Orderable, quantity = 1) => orderMode(p, quantity) === "now";

/** Can go in the cart at all: on the shelf, or priced and "available on request" (confirmed before payment). */
export const canOrderOnline = (p: Orderable, quantity = 1) => orderMode(p, quantity) !== null;
