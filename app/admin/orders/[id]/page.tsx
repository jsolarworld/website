import Link from "next/link";
import { notFound } from "next/navigation";
import { ChargeForm, ConfirmOrderForm, RecordTransferForm, RemoveChargeButton, ReverifyForm, StatusForm, TransferCheck } from "@/components/admin/order-actions";
import { OrderStatusBand } from "@/components/order/order-status";
import { Card, CardBody, Container, Eyebrow, Notice, StatusDot, buttonClass, statusAccent } from "@/components/ui";
import { requireStaff } from "@/lib/admin/guard";
import { can } from "@/lib/admin/permissions";
import { receiptPreviewUrl } from "@/lib/cloudinary";
import { db } from "@/lib/db";
import { toLagosInput } from "@/lib/orders/payment-form";
import { OPEN_FOR_CHARGES, PAYMENT_TONE, STATUS_LABEL, STATUS_TONE, isReported, nextStatuses, type OrderStatus } from "@/lib/orders/rules";
import { invoicePath } from "@/lib/orders/service";
import { formatNaira, telLink } from "@/lib/site";

export const metadata = { title: "Order" };

const fmt = new Intl.DateTimeFormat("en-NG", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

const PAYMENT_STATE: Record<string, string> = {
  PENDING: "waiting",
  REPORTED: "customer says paid",
  PROOF_SUBMITTED: "customer says paid",
  CONFIRMED: "received",
  REJECTED: "not found in the bank",
  FAILED: "failed",
  REFUNDED: "refunded",
};

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("orders:read");
  const { id } = await params;
  const order = await db.order.findUnique({
    where: { id },
    include: { items: true, charges: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "desc" } }, events: { orderBy: { createdAt: "asc" } } },
  });
  if (!order) notFound();

  const actorIds = [...new Set([...order.events.map((e) => e.actorId), ...order.payments.map((p) => p.confirmedById)].filter((x): x is string => Boolean(x)))];
  const actors = actorIds.length ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }) : [];
  const actorName = new Map(actors.map((a) => [a.id, a.name]));

  const status = order.status as OrderStatus;
  const balance = order.totalNgn - order.amountPaidNgn;
  const reported = order.payments.filter((p) => p.method === "BANK_TRANSFER" && isReported(p.status));
  const paystackOpen = status === "PENDING_PAYMENT" && order.payments.some((p) => p.method === "PAYSTACK" && p.status === "PENDING");
  const late = order.events.some((e) => e.note?.startsWith("PAID AFTER"));
  const overpaid = balance < 0;
  const canMoney = can(staff.role, "payments:confirm");
  const canWrite = can(staff.role, "orders:write");
  const open = OPEN_FOR_CHARGES.has(status);
  const now = toLagosInput(new Date());
  const whatsapp = `https://wa.me/${order.phone.replace("+", "")}`;
  const owed = balance > 0 && status !== "PENDING_PAYMENT" && open ? ` ${formatNaira(balance)} still owed.` : "";
  // What the staff member should do next, under the coloured status band.
  const nextStep: Record<OrderStatus, string> = {
    AWAITING_CONFIRMATION: "Check you can supply each item and today's price, then confirm below. The customer gets the account details only then.",
    PENDING_PAYMENT:
      reported.length > 0
        ? "The customer says they paid. Check the bank app (not the receipt), then confirm or reject below."
        : `Waiting for ${formatNaira(balance)}${order.amountPaidNgn > 0 ? ` (${formatNaira(order.amountPaidNgn)} already in)` : ""}${order.expiresAt ? `, held until ${fmt.format(order.expiresAt)}` : ""}.`,
    PAID: `Paid. Prepare the order, then move it on.${owed}`,
    PROCESSING: `Being prepared. Move it to ready for pickup or out for delivery.${owed}`,
    READY_FOR_PICKUP: `Waiting for the customer to collect. Mark it completed when they do.${owed}`,
    OUT_FOR_DELIVERY: `On its way. Mark it completed once delivered.${owed}`,
    COMPLETED: "Done.",
    CANCELLED:
      reported.length > 0
        ? "Cancelled, but the customer says they paid. Check the bank app, then confirm or reject below."
        : order.amountPaidNgn > 0
          ? `Cancelled, but ${formatNaira(order.amountPaidNgn)} was paid. Contact the customer: refund it or agree what to do.`
          : "Cancelled. Nothing was paid.",
    REFUNDED: "Refunded.",
  };

  return (
    <Container className="max-w-4xl py-8">
      <Link href="/admin/orders" className="text-sm text-muted hover:text-strong">
        ← All orders
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-bold">{order.orderNumber}</h1>
        <span className="text-sm text-muted">{order.paymentMethod === "PAYSTACK" ? "Chose card" : "Chose bank transfer"}</span>
      </div>
      <p className="mt-1 text-sm text-muted">Placed {fmt.format(order.createdAt)}</p>
      <OrderStatusBand status={status} className="mt-4">
        {nextStep[status]}
      </OrderStatusBand>

      {late && (
        <Notice tone="danger" title="Money arrived after the order was cancelled" className="mt-5">
          See the history below. Contact the customer: substitute, refund, or take the rest of the money.
        </Notice>
      )}
      {overpaid && (
        <Notice tone="warning" title={`Overpaid by ${formatNaira(-balance)}`} className="mt-5">
          Refund the difference or agree with the customer what to do with it.
        </Notice>
      )}

      <div className="mt-6 space-y-6">
        {status === "AWAITING_CONFIRMATION" && canWrite && (
          <ConfirmOrderForm orderId={order.id} items={order.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, unitPriceNgn: i.unitPriceNgn, onRequest: i.onRequest }))} />
        )}

        {reported.length > 0 &&
          (canMoney ? (
            reported.map((p) => (
              <TransferCheck
                key={p.id}
                orderId={order.id}
                now={now}
                transfer={{
                  id: p.id,
                  amountNgn: p.amountNgn,
                  payerName: p.payerName ?? "",
                  reportedAt: fmt.format(p.reportedAt ?? p.createdAt),
                  proofUrl: p.proofUrl,
                  proofPreview: p.proofUrl ? receiptPreviewUrl(p.proofUrl) : null,
                }}
              />
            ))
          ) : (
            <Notice tone="warning">The customer reported a transfer. An owner or the store manager must check the bank account and confirm it.</Notice>
          ))}

        {canMoney && status !== "AWAITING_CONFIRMATION" && status !== "REFUNDED" && (balance > 0 || status === "CANCELLED") && (
          <RecordTransferForm orderId={order.id} balanceNgn={Math.max(balance, 0) || order.totalNgn} payerName={order.fullName} now={now} />
        )}

        {paystackOpen && canWrite && <ReverifyForm orderId={order.id} />}

        {canWrite && nextStatuses(status).length > 0 && <StatusForm orderId={order.id} next={nextStatuses(status)} />}
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Card>
          <CardBody className="space-y-1 text-sm">
            <Eyebrow>Customer</Eyebrow>
            <p className="font-medium text-strong">{order.fullName}</p>
            <p>
              <a href={telLink(order.phone.replace("+234", "0"))} className="text-navy-600 underline">
                {order.phone}
              </a>{" "}
              ·{" "}
              <a href={whatsapp} className="text-navy-600 underline" target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            </p>
            <p className="text-muted">{order.email}</p>
            <p className="pt-2 text-muted">
              {order.fulfilment === "PICKUP" ? "Collects at the shop" : `Delivery: ${[order.deliveryAddress, order.deliveryArea, order.deliveryState].filter(Boolean).join(", ")}`}
            </p>
            {order.landmark && <p className="text-muted">Landmark: {order.landmark}</p>}
            {order.notes && <p className="text-muted">Note: {order.notes}</p>}
            <p className="pt-2">
              <Link href={invoicePath(order.orderNumber)} className="text-navy-600 underline" target="_blank">
                {balance > 0 ? "Invoice" : "Receipt"} (the customer&apos;s copy)
              </Link>
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3 text-sm">
            <Eyebrow>Payments</Eyebrow>
            {order.payments.length === 0 && <p className="text-muted">Nothing reported or received yet.</p>}
            {order.payments.map((p) => (
              <div key={p.id} className={`rounded-md bg-sunken p-3 ${statusAccent(PAYMENT_TONE[p.status] ?? "neutral")}`}>
                <p className="font-medium text-strong">
                  {p.method === "PAYSTACK" ? "Paystack" : "Bank transfer"} · {formatNaira(p.receivedNgn ?? p.amountNgn)} · {PAYMENT_STATE[p.status] ?? p.status.toLowerCase()}
                </p>
                {p.payerName && <p className="text-muted">From: {p.payerName}</p>}
                {p.receivedNgn != null && p.receivedNgn !== p.amountNgn && <p className="text-muted">Customer said {formatNaira(p.amountNgn)}</p>}
                {p.reference && <p className="font-mono text-xs text-muted">{p.reference}</p>}
                {p.bankReference && <p className="font-mono text-xs text-muted">Bank ref: {p.bankReference}</p>}
                {p.rejectedReason && <p className="text-muted">Not found: {p.rejectedReason}</p>}
                {p.confirmedById && actorName.get(p.confirmedById) && <p className="text-xs text-muted">Checked by {actorName.get(p.confirmedById)}</p>}
                {p.proofUrl && (
                  <a href={receiptPreviewUrl(p.proofUrl)} target="_blank" rel="noopener noreferrer" className="text-navy-600 underline">
                    View receipt
                  </a>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <CardBody>
          <Eyebrow>Items and charges</Eyebrow>
          <ul className="mt-3 divide-y divide-line text-sm">
            {order.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-4 py-2">
                <span>
                  {i.name} <span className="text-muted">× {i.quantity}</span>
                  {i.onRequest && <span className="ml-2 text-xs text-muted">(on request{i.reserved ? "" : ", not from stock"})</span>}
                </span>
                <span className="numeric">{formatNaira(i.unitPriceNgn * i.quantity)}</span>
              </li>
            ))}
            {order.charges.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-4 py-2">
                <span>{c.label}</span>
                <span className="flex items-center gap-2">
                  <span className="numeric">{formatNaira(c.amountNgn)}</span>
                  {canWrite && open && <RemoveChargeButton orderId={order.id} chargeId={c.id} />}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between font-semibold">
              <dt>Total</dt>
              <dd className="numeric">{formatNaira(order.totalNgn)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Paid</dt>
              <dd className="numeric">{formatNaira(order.amountPaidNgn)}</dd>
            </div>
            <div className="flex justify-between font-semibold">
              <dt>{overpaid ? "Overpaid" : "Still owed"}</dt>
              <dd className="numeric">{formatNaira(Math.abs(balance))}</dd>
            </div>
          </dl>
          {canWrite && open && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-3 text-sm text-muted">Add the delivery cost once agreed with the customer on WhatsApp (or another agreed charge). They are emailed the new amount to pay.</p>
              <ChargeForm orderId={order.id} />
            </div>
          )}
        </CardBody>
      </Card>

      <div className="mt-6">
        <Eyebrow>History</Eyebrow>
        <ol className="mt-3 space-y-2 text-sm">
          {order.events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3">
              <StatusDot tone={STATUS_TONE[e.to as OrderStatus]} />
              <span className="numeric w-40 shrink-0 text-muted">{fmt.format(e.createdAt)}</span>
              <span>
                {e.from !== e.to ? STATUS_LABEL[e.to as OrderStatus] : ""}
                {e.note ? `${e.from !== e.to ? ": " : ""}${e.note}` : ""}
                {e.actorId && actorName.get(e.actorId) ? <span className="text-muted"> ({actorName.get(e.actorId)})</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-8">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "outline" })}>
          Message the customer on WhatsApp
        </a>
      </div>
    </Container>
  );
}
