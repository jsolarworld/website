import { db } from "./db";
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

export const getProduct = (slug: string) =>
  db.product.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      brand: true,
      category: true,
      media: { orderBy: { sortOrder: "asc" } },
      packageSpec: true,
      components: { include: { component: true } },
    },
  });

export const getCategory = (slug: string) => db.category.findUnique({ where: { slug } });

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
