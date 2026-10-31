import Link from "next/link";
import { Card, CardBody, Container, EmptyState, Eyebrow, statusAccent } from "@/components/ui";
import { requireStaff } from "@/lib/admin/guard";
import { receiptPreviewUrl } from "@/lib/cloudinary";
import { db } from "@/lib/db";
import { REPORTED_STATES } from "@/lib/orders/rules";
import { formatNaira } from "@/lib/site";

export const metadata = { title: "Payments to check" };

const fmt = new Intl.DateTimeFormat("en-NG", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

/** How long a customer has been waiting, as of this request. */
function waited(from: Date): string {
  const mins = Math.max(0, Math.round((Date.now() - from.getTime()) / 60_000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

/**
 * The bank-transfer desk: transfers customers have reported (oldest first, so nobody waits longest), and orders still
 * waiting for money. Open the bank app next to this page and work down the first list.
 */
export default async function PaymentsPage() {
  await requireStaff("payments:confirm");
  const [reported, waiting] = await Promise.all([
    db.payment.findMany({
      where: { method: "BANK_TRANSFER", status: { in: [...REPORTED_STATES] } },
      include: { order: { select: { id: true, orderNumber: true, fullName: true, totalNgn: true, amountPaidNgn: true, status: true } } },
      orderBy: { reportedAt: "asc" },
      take: 200,
    }),
    db.order.findMany({
      where: { status: "PENDING_PAYMENT", payments: { none: { status: { in: [...REPORTED_STATES] } } } },
      select: { id: true, orderNumber: true, fullName: true, totalNgn: true, amountPaidNgn: true, expiresAt: true, paymentMethod: true },
      orderBy: { createdAt: "asc" },
      take: 200,
    }),
  ]);

  return (
    <Container className="py-8">
      <h1 className="text-display-3">Payments to check</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Open the bank app beside this page. For each transfer, find the money (same amount, same sender name, narration usually the order number), then confirm it on the order. Only
        what you see in the bank counts: a receipt can be faked.
      </p>

      <section className="mt-8">
        <Eyebrow>Customers say they paid ({reported.length})</Eyebrow>
        {reported.length === 0 ? (
          <EmptyState className="mt-3" title="Nothing to check" description="Transfers customers report appear here, oldest first." />
        ) : (
          <ul className="mt-3 grid gap-3">
            {reported.map((p) => (
              <li key={p.id}>
                <Card interactive className={statusAccent(p.order.status === "CANCELLED" ? "danger" : "warning")}>
                  <CardBody className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-lg font-semibold text-strong">
                        {formatNaira(p.amountNgn)} <span className="font-normal text-muted">from</span> {p.payerName}
                      </p>
                      <p className="text-sm text-muted">
                        <span className="font-mono">{p.order.orderNumber}</span> · {p.order.fullName} · owes {formatNaira(Math.max(0, p.order.totalNgn - p.order.amountPaidNgn))}
                      </p>
                      <p className="text-sm text-muted">
                        Told us {fmt.format(p.reportedAt ?? p.createdAt)} · waiting {waited(p.reportedAt ?? p.createdAt)}
                        {p.proofUrl ? " · receipt attached" : ""}
                        {p.order.status === "CANCELLED" ? <strong className="text-alert-700"> · ORDER WAS CANCELLED</strong> : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      {p.proofUrl && (
                        // eslint-disable-next-line @next/next/no-img-element -- a Cloudinary receipt thumbnail
                        <img src={receiptPreviewUrl(p.proofUrl)} alt="" className="h-16 w-auto rounded border border-line bg-surface object-contain" />
                      )}
                      <Link href={`/admin/orders/${p.order.id}`} className="text-sm font-semibold text-navy-600 underline after:absolute after:inset-0">
                        Check it
                      </Link>
                    </div>
                  </CardBody>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <Eyebrow>Waiting for a transfer ({waiting.length})</Eyebrow>
        {waiting.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No unpaid orders.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-xl text-left text-sm">
              <thead className="border-b border-line text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 text-right font-medium">Owes</th>
                  <th className="px-4 py-3 font-medium">Held until</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {waiting.map((o) => (
                  <tr key={o.id} className="hover:bg-sunken">
                    <td className={`px-4 py-3 ${statusAccent("warning")}`}>
                      <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-semibold text-navy-700 hover:underline">
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{o.fullName}</td>
                    <td className="numeric px-4 py-3 text-right">{formatNaira(o.totalNgn - o.amountPaidNgn)}</td>
                    <td className="px-4 py-3 text-muted">{o.amountPaidNgn > 0 ? "Part paid: no expiry" : o.expiresAt ? fmt.format(o.expiresAt) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-sm text-muted">Money in the bank for one of these, but the customer never told us? Open the order and use &ldquo;Record a transfer that is already in the bank&rdquo;.</p>
      </section>
    </Container>
  );
}
