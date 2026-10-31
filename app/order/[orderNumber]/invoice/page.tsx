import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/order/print-button";
import { Container, StatusStamp, buttonClass, printColours, statusFill, statusInk, type StatusTone } from "@/components/ui";
import { normalizeOrderNumber, type OrderStatus } from "@/lib/orders/rules";
import { getOrderByNumber, orderPath, tokenOk } from "@/lib/orders/service";
import { getBank } from "@/lib/settings";
import { SITE, formatNaira } from "@/lib/site";
import logo from "@/public/j-solar-world-logo.png";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

type Props = { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ t?: string }> };

const day = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });
const dayTime = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

/**
 * One printable page per order: an invoice while money is owed (with the account details, for businesses and for
 * relatives paying on the customer's behalf), a receipt once it is paid. The browser's "Save as PDF" makes the file.
 */
export default async function InvoicePage({ params, searchParams }: Props) {
  const orderNumber = normalizeOrderNumber((await params).orderNumber);
  const { t } = await searchParams;
  if (!tokenOk(orderNumber, t)) notFound();
  const order = await getOrderByNumber(orderNumber);
  if (!order) notFound();

  const status = order.status as OrderStatus;
  const balance = order.totalNgn - order.amountPaidNgn;
  // What the document is, its colour (the same meaning as on the order page) and the stamp that says its state.
  const doc: { kind: string; tone: StatusTone; stamp: string } =
    status === "AWAITING_CONFIRMATION"
      ? { kind: "Order request", tone: "brand", stamp: "Not confirmed" }
      : status === "CANCELLED"
        ? { kind: "Cancelled order", tone: "danger", stamp: "Cancelled" }
        : status === "REFUNDED"
          ? { kind: "Receipt", tone: "neutral", stamp: "Refunded" }
          : balance > 0
            ? { kind: "Invoice", tone: "warning", stamp: order.amountPaidNgn > 0 ? "Part paid" : "Payment due" }
            : { kind: "Receipt", tone: "positive", stamp: "Paid" };
  const { kind } = doc;
  const bank = kind === "Invoice" ? await getBank() : null;
  const received = order.payments.filter((p) => p.status === "CONFIRMED");
  const place = order.fulfilment === "PICKUP" ? "Collection from our shop" : [order.deliveryAddress, order.deliveryArea, order.deliveryState].filter(Boolean).join(", ");

  return (
    <Container className="max-w-3xl py-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap gap-3 print:hidden">
        <PrintButton label={`Print or save the ${kind.toLowerCase()} as PDF`} />
        <Link href={orderPath(order.orderNumber)} className={buttonClass({ variant: "outline" })}>
          Back to your order
        </Link>
      </div>

      <article className="overflow-hidden rounded-lg border border-line bg-surface text-sm text-strong print:border-0" style={printColours}>
        <div aria-hidden className={`h-2 ${statusFill(doc.tone)}`} style={printColours} />
        <div className="p-6 sm:p-10 print:px-0 print:pt-4 print:pb-0">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <div>
            <Image src={logo} alt={SITE.name} width={140} className="h-auto" priority />
            <p className="mt-3 font-semibold">{SITE.name}</p>
            <p className="text-muted">Registered business name, BN 9403389</p>
            <p className="text-muted">{SITE.address}</p>
            <p className="text-muted">
              {SITE.phones.join(" / ")} · {SITE.email}
            </p>
          </div>
          <div className="text-right">
            <h1 className="font-display text-2xl font-extrabold uppercase">{kind}</h1>
            <div className="my-3">
              <StatusStamp tone={doc.tone}>{doc.stamp}</StatusStamp>
            </div>
            <p className="mt-1 font-mono">{order.orderNumber}</p>
            <p className="text-muted">Date: {day.format(order.createdAt)}</p>
            {kind === "Invoice" && order.expiresAt && <p className="text-muted">Pay by: {dayTime.format(order.expiresAt)}</p>}
            {kind === "Receipt" && order.paidAt && <p className="text-muted">Paid: {day.format(order.paidAt)}</p>}
          </div>
        </header>

        <section className="grid gap-6 border-b border-line py-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">For</p>
            <p className="mt-1 font-semibold">{order.fullName}</p>
            <p>{order.phone}</p>
            <p>{order.email}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Fulfilment</p>
            <p className="mt-1">{place}</p>
            {order.fulfilment !== "PICKUP" && <p className="text-muted">Delivery is agreed with you on WhatsApp and paid separately unless it is listed below.</p>}
          </div>
        </section>

        <table className="mt-6 w-full text-left">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="py-2 font-semibold">Item</th>
              <th className="py-2 text-right font-semibold">Qty</th>
              <th className="py-2 text-right font-semibold">Unit price</th>
              <th className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {order.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2 pr-4">{i.name}</td>
                <td className="numeric py-2 text-right">{i.quantity}</td>
                <td className="numeric py-2 text-right">{formatNaira(i.unitPriceNgn)}</td>
                <td className="numeric py-2 text-right">{formatNaira(i.unitPriceNgn * i.quantity)}</td>
              </tr>
            ))}
            {order.charges.map((c) => (
              <tr key={c.id}>
                <td className="py-2 pr-4" colSpan={3}>
                  {c.label}
                </td>
                <td className="numeric py-2 text-right">{formatNaira(c.amountNgn)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-4 max-w-xs space-y-1">
          <div className="flex justify-between">
            <dt className="text-muted">VAT</dt>
            <dd className="numeric">Not charged</dd>
          </div>
          <div className="flex justify-between text-base font-bold">
            <dt>Total</dt>
            <dd className="numeric">{formatNaira(order.totalNgn)}</dd>
          </div>
          {order.amountPaidNgn > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">Paid</dt>
              <dd className="numeric">{formatNaira(order.amountPaidNgn)}</dd>
            </div>
          )}
          <div className={`flex justify-between font-semibold ${statusInk(doc.tone)}`}>
            <dt>{balance >= 0 ? "Amount due" : "Overpaid"}</dt>
            <dd className="numeric">{formatNaira(Math.abs(balance))}</dd>
          </div>
        </dl>

        {received.length > 0 && (
          <section className="mt-6 border-t border-line pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Payments received</p>
            <ul className="mt-2 space-y-1">
              {received.map((p) => (
                <li key={p.id} className="flex justify-between gap-4">
                  <span>
                    {dayTime.format(p.receivedAt ?? p.confirmedAt ?? p.createdAt)} · {p.method === "PAYSTACK" ? `Card (${p.reference})` : `Bank transfer${p.bankReference ? ` (${p.bankReference})` : ""}`}
                  </span>
                  <span className="numeric">{formatNaira(p.receivedNgn ?? p.amountNgn)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {bank && (
          <section className="mt-6 rounded-md border border-line p-4">
            <p className="font-semibold">Pay by bank transfer</p>
            <p className="mt-1">
              {bank.bankName} · Account number <strong className="font-mono">{bank.accountNumber}</strong> · {bank.accountName}
            </p>
            <p className="mt-1">
              Narration: <strong className="font-mono">{order.orderNumber}</strong>. Our account number does not change; if anyone gives you a different one, call {SITE.phones[0]}.
            </p>
          </section>
        )}

        {kind === "Order request" && <p className="mt-6 font-semibold">Not yet confirmed: we check availability and prices first. Please do not pay before we confirm.</p>}

        <footer className="mt-8 border-t border-line pt-4 text-xs text-muted">
          <p>Prices in Nigerian naira. No VAT is charged. Returns are accepted only for unopened, unused items on the day of purchase; warranty depends on the product.</p>
          <p className="mt-1">{SITE.url.replace(/^https?:\/\//, "")} · Thank you for your business.</p>
        </footer>
        </div>
      </article>
    </Container>
  );
}
