import Link from "next/link";
import { Badge, Container, EmptyState, StatusDot, statusAccent } from "@/components/ui";
import { requireStaff } from "@/lib/admin/guard";
import { db } from "@/lib/db";
import { REPORTED_STATES, STATUS_LABEL, STATUS_TONE, type OrderStatus } from "@/lib/orders/rules";
import { expireStaleOrders } from "@/lib/orders/service";
import { formatNaira } from "@/lib/site";
import type { Prisma } from "@/generated/prisma/client";

export const metadata = { title: "Orders" };

const STATUSES = Object.keys(STATUS_LABEL) as OrderStatus[];
const fmt = new Intl.DateTimeFormat("en-NG", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireStaff("orders:read");
  await expireStaleOrders().catch(() => null);
  const { status, q } = await searchParams;
  const filter = STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : undefined;

  const where: Prisma.OrderWhereInput = {
    ...(filter ? { status: filter } : {}),
    ...(q ? { OR: [{ orderNumber: { contains: q.toUpperCase() } }, { fullName: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "").slice(-10) || "x" } }, { email: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const [orders, reported, toConfirm] = await Promise.all([
    db.order.findMany({ where, include: { payments: { where: { status: { in: [...REPORTED_STATES] } }, select: { id: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.payment.count({ where: { method: "BANK_TRANSFER", status: { in: [...REPORTED_STATES] } } }),
    db.order.count({ where: { status: "AWAITING_CONFIRMATION" } }),
  ]);

  return (
    <Container className="py-8">
      <h1 className="text-display-3">Orders</h1>
      {(reported > 0 || toConfirm > 0) && (
        <div className="mt-3 space-y-2">
          {reported > 0 && (
            <p className={`rounded-md bg-ember-50 px-4 py-3 text-sm text-ember-700 ${statusAccent("warning")}`}>
              <strong>{reported}</strong> transfer{reported === 1 ? "" : "s"} reported by customers, waiting for you to check the bank account.{" "}
              <Link href="/admin/payments" className="underline">
                Check payments
              </Link>
            </p>
          )}
          {toConfirm > 0 && (
            <p className={`rounded-md bg-navy-50 px-4 py-3 text-sm text-navy-900 ${statusAccent("brand")}`}>
              <strong>{toConfirm}</strong> order{toConfirm === 1 ? "" : "s"} with items on request, waiting for you to confirm availability and price.{" "}
              <Link href="/admin/orders?status=AWAITING_CONFIRMATION" className="underline">
                Show them
              </Link>
            </p>
          )}
        </div>
      )}

      <form method="get" className="mt-5 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Order number, name, phone or email" className="h-11 w-full max-w-sm rounded-md border border-line-strong bg-surface px-3 text-sm" aria-label="Search orders" />
        {filter && <input type="hidden" name="status" value={filter} />}
        <button className="h-11 rounded-md bg-chassis px-5 text-sm font-semibold text-on-chassis">Search</button>
      </form>

      <nav className="mt-4 flex flex-wrap gap-2" aria-label="Filter by status">
        <Link href="/admin/orders" className={`rounded-full px-3 py-1 text-sm ${!filter ? "bg-chassis text-white" : "bg-sunken text-default"}`}>
          All
        </Link>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/orders?status=${s}`}
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm ${filter === s ? "bg-chassis text-white" : "bg-sunken text-default"}`}
          >
            <StatusDot tone={STATUS_TONE[s]} />
            {STATUS_LABEL[s]}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <EmptyState className="mt-6" title="No orders yet" description="Orders placed on the website appear here." />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="border-b border-line text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Money</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {orders.map((o) => {
                const owed = o.totalNgn - o.amountPaidNgn;
                return (
                  <tr key={o.id} className="hover:bg-sunken">
                    <td className={`px-4 py-3 ${statusAccent(o.payments.length > 0 ? "warning" : STATUS_TONE[o.status as OrderStatus])}`}>
                      <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-semibold text-navy-700 hover:underline">
                        {o.orderNumber}
                      </Link>
                      <p className="text-xs text-muted">{fmt.format(o.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      {o.fullName}
                      <p className="text-xs text-muted">{o.phone}</p>
                    </td>
                    <td className="numeric px-4 py-3 text-right">{formatNaira(o.totalNgn)}</td>
                    <td className="px-4 py-3 text-muted">
                      {o.payments.length > 0 ? (
                        <span className="font-medium text-ember-700">Check the bank</span>
                      ) : o.amountPaidNgn === 0 ? (
                        o.paymentMethod === "PAYSTACK" ? "Card, unpaid" : "Transfer, unpaid"
                      ) : owed > 0 ? (
                        `Paid ${formatNaira(o.amountPaidNgn)}, ${formatNaira(owed)} owed`
                      ) : (
                        "Paid in full"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[o.status as OrderStatus]}>{STATUS_LABEL[o.status as OrderStatus]}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Container>
  );
}
