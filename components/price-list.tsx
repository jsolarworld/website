import Link from "next/link";
import { Card } from "@/components/ui";
import { effectivePrice, stockStatus, type ProductCardData } from "@/lib/catalogue";
import type { QA } from "@/lib/seo/categories";
import { formatSize, sizeOf, type SizeDimension, type SizeGroup } from "@/lib/seo/sizes";
import { formatNaira, jsonLd } from "@/lib/site";

/**
 * The blocks the price-list pages (category, size, brand) share: a full price table, a price-by-size table,
 * a buying guide and a questions list. Plain server HTML, so search engines and AI tools read the prices
 * and answers without running any script.
 */

const th = "px-4 py-2.5 font-medium";
const td = "px-4 py-2.5";

export function PriceTable({
  products,
  dim,
  showBrand = true,
  showCategory = false,
  caption,
}: {
  products: ProductCardData[];
  dim?: SizeDimension | null;
  showBrand?: boolean;
  showCategory?: boolean;
  caption: string;
}) {
  return (
    <Card className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className={th}>Product</th>
            {dim && <th scope="col" className={th}>Size</th>}
            {showCategory && <th scope="col" className={`${th} hidden sm:table-cell`}>Type</th>}
            {showBrand && <th scope="col" className={`${th} hidden sm:table-cell`}>Brand</th>}
            <th scope="col" className={`${th} text-right`}>Price</th>
            <th scope="col" className={`${th} hidden md:table-cell`}>Availability</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {products.map((p) => {
            const price = effectivePrice(p);
            const size = dim ? sizeOf(p.specs, dim) : null;
            return (
              <tr key={p.id}>
                <td className={td}>
                  <Link href={`/products/${p.slug}`} className="text-strong hover:underline">
                    {p.name}
                  </Link>
                </td>
                {dim && <td className={`${td} numeric whitespace-nowrap`}>{size != null ? formatSize(size, dim.unit) : "–"}</td>}
                {showCategory && <td className={`${td} hidden text-muted sm:table-cell`}>{p.category.name}</td>}
                {showBrand && <td className={`${td} hidden text-muted sm:table-cell`}>{p.brand?.name ?? "–"}</td>}
                <td className={`${td} numeric whitespace-nowrap text-right font-medium text-strong`}>
                  {price != null ? formatNaira(price) : <span className="font-normal text-muted">On request</span>}
                </td>
                <td className={`${td} hidden whitespace-nowrap text-muted md:table-cell`}>{stockStatus(p).label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/** One row per size: how many models, and the price range. A size with its own page links to it; a single product links to itself. */
export function SizeTable({ groups, basePath, caption }: { groups: SizeGroup<ProductCardData>[]; basePath: string; caption: string }) {
  return (
    <Card className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className={th}>Size</th>
            <th scope="col" className={`${th} text-right`}>Models</th>
            <th scope="col" className={`${th} text-right`}>From</th>
            <th scope="col" className={`${th} text-right`}>To</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {groups.map((g) => {
            const prices = g.products.map(effectivePrice).filter((x): x is number => x != null);
            const href = g.hasPage ? `${basePath}/${g.slug}` : `/products/${g.products[0].slug}`;
            return (
              <tr key={g.slug}>
                <td className={td}>
                  <Link href={href} className="numeric text-strong hover:underline">
                    {g.label}
                  </Link>
                </td>
                <td className={`${td} numeric text-right`}>{g.products.length}</td>
                <td className={`${td} numeric whitespace-nowrap text-right`}>{prices.length ? formatNaira(Math.min(...prices)) : "On request"}</td>
                <td className={`${td} numeric whitespace-nowrap text-right`}>{prices.length > 1 ? formatNaira(Math.max(...prices)) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

export function BuyingGuide({ title, items }: { title: string; items: { title: string; body: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="text-title">{title}</h2>
      <div className="mt-5 grid gap-6 sm:grid-cols-2">
        {items.map((g) => (
          <div key={g.title}>
            <h3 className="text-subtitle">{g.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{g.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Questions and answers, open one at a time. The answers are in the HTML (and in FAQPage JSON-LD) either way. */
export function FaqList({ title, items }: { title: string; items: QA[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="text-title">{title}</h2>
      <div className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
        {items.map((x, i) => (
          <details key={x.q} className="group px-4 py-3.5 sm:px-5" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
              <h3 className="text-base font-medium text-strong">{x.q}</h3>
              <span aria-hidden className="mt-0.5 text-lg leading-none text-muted transition-transform duration-150 group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{x.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** One <script type="application/ld+json"> per block. */
export function JsonLd({ data }: { data: unknown[] }) {
  return (
    <>
      {data.map((d, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(d) }} />
      ))}
    </>
  );
}
