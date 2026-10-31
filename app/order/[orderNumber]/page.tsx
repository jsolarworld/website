import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { retryPayment } from "@/app/order/actions";
import { AutoRefresh } from "@/components/order/auto-refresh";
import { CopyButton } from "@/components/order/copy-button";
import { ReportTransfer } from "@/components/order/report-transfer";
import { OrderStatusBand } from "@/components/order/order-status";
import { Button, Card, CardBody, Container, Eyebrow, Notice, Panel, Price, Section, StatusDot, buttonClass, statusAccent, statusInk } from "@/components/ui";
import { OPEN_FOR_CHARGES, STATUS_LABEL, STATUS_TONE, isReported, normalizeOrderNumber, type OrderStatus } from "@/lib/orders/rules";
import { getOrderByNumber, invoicePath, reconcileOrder, tokenOk } from "@/lib/orders/service";
import { getBank, paystackAvailable } from "@/lib/settings";
import { SITE, formatNaira, whatsappLink } from "@/lib/site";

// Belongs to one customer: never indexed.
export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

type Props = { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ t?: string; pay?: string; report?: string }> };

const fmt = new Intl.DateTimeFormat("en-NG", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

// Messages for the no-JavaScript report form. Fixed text per code: nothing from the address bar is ever shown.
const REPORT_NOTICE: Record<string, { tone: "positive" | "danger"; text: string }> = {
  ok: { tone: "positive", text: "Thank you. We are checking our bank account and will confirm here and by email." },
  invalid: { tone: "danger", text: "Please enter the name on the account you paid from and the amount you sent." },
  file: { tone: "danger", text: "The receipt must be a photo, a screenshot or a PDF under 4 MB." },
  upload: { tone: "danger", text: "The receipt upload failed. Try again, or send it to us on WhatsApp." },
  closed: { tone: "danger", text: "This order cannot take a payment report right now. Please message us on WhatsApp." },
  failed: { tone: "danger", text: "Something went wrong. Please try again, or message us on WhatsApp." },
};

export default async function OrderPage({ params, searchParams }: Props) {
  const orderNumber = normalizeOrderNumber((await params).orderNumber);
  const { t, pay, report } = await searchParams;
  // The order number alone is not enough: the link carries a token only the customer was given.
  if (!tokenOk(orderNumber, t)) notFound();
  const token = t!;

  let order = await getOrderByNumber(orderNumber);
  if (!order) notFound();
  // No webhooks: a customer who paid by card and closed the tab is caught here (and by the expiry sweep).
  if (order.status === "PENDING_PAYMENT" && order.payments.some((p) => p.method === "PAYSTACK" && p.status === "PENDING")) {
    await reconcileOrder(order.id);
    order = (await getOrderByNumber(orderNumber))!;
  }

  const status = order.status as OrderStatus;
  const balance = order.totalNgn - order.amountPaidNgn;
  const card = await paystackAvailable();
  const reported = order.payments.filter((p) => p.method === "BANK_TRANSFER" && isReported(p.status));
  const received = order.payments.filter((p) => p.status === "CONFIRMED").sort((a, b) => +(a.receivedAt ?? a.createdAt) - +(b.receivedAt ?? b.createdAt));
  const lastRejected = order.payments.find((p) => p.status === "REJECTED");
  const owing = balance > 0 && status !== "AWAITING_CONFIRMATION" && OPEN_FOR_CHARGES.has(status);
  const cardFirst = owing && status === "PENDING_PAYMENT" && order.paymentMethod === "PAYSTACK" && card;
  const bank = owing ? await getBank() : null;
  const help = whatsappLink(`Hello ${SITE.shortName}, about my order ${order.orderNumber}`);
  const receiptOnWhatsapp = whatsappLink(`Hello ${SITE.shortName}, here is my transfer receipt for order ${order.orderNumber} (${formatNaira(Math.max(balance, 0))}).`);
  const waiting = status === "AWAITING_CONFIRMATION" || status === "PENDING_PAYMENT" || reported.length > 0;
  const notice = report ? REPORT_NOTICE[report] : undefined;

  // One or two lines under the coloured status band: what this state means for the customer, and what to do.
  const stillOwed = owing && status !== "PENDING_PAYMENT" ? ` ${formatNaira(balance)} is still to pay (see below).` : "";
  const payBy = order.expiresAt ? ` before ${fmt.format(order.expiresAt)}` : "";
  const hint: Record<OrderStatus, string> = {
    AWAITING_CONFIRMATION: "We are checking that we have everything, and the price. Please do not pay yet: we will send you the amount and our account number.",
    PENDING_PAYMENT:
      reported.length > 0
        ? "We are checking our bank account for your transfer. Your items stay reserved meanwhile."
        : `Pay ${formatNaira(balance)} ${cardFirst ? "by card or bank transfer" : "by bank transfer"}${payBy} to keep your items.`,
    PAID: `Payment received. We will prepare your order and tell you when it is ready.${stillOwed}`,
    PROCESSING: `We are preparing your order.${stillOwed}`,
    READY_FOR_PICKUP:
      order.fulfilment === "PICKUP" ? `Your order is ready. Collect it from ${SITE.address}. Bring your order number.${stillOwed}` : `Your order is ready to go out.${stillOwed}`,
    OUT_FOR_DELIVERY: `Your order is on its way.${stillOwed}`,
    COMPLETED: "Order complete. Thank you for buying from us. Keep your receipt: it is your proof of purchase.",
    CANCELLED:
      order.amountPaidNgn > 0
        ? `This order was cancelled. We have received ${formatNaira(order.amountPaidNgn)} from you and will contact you about it.`
        : reported.length > 0
          ? "This order was cancelled. We are checking our bank account for the transfer you told us about, and will contact you."
          : "This order was cancelled. If you had already paid, tell us below and we will sort it out.",
    REFUNDED: "This order was refunded. If the money has not reached you, please call us.",
  };

  const title =
    status === "AWAITING_CONFIRMATION"
      ? "Thank you. We are checking your order."
      : status === "PENDING_PAYMENT"
        ? reported.length > 0
          ? "Thank you. We are checking your payment."
          : "Thank you. One more step: payment."
        : status === "CANCELLED"
          ? "This order was cancelled"
          : "Thank you for your order";

  return (
    <Section tone="page" className="py-10 sm:py-14">
      {waiting && <AutoRefresh />}
      <Container className="max-w-3xl">
        <Eyebrow>Order {order.orderNumber}</Eyebrow>
        <h1 className="mt-2 text-display-3">{title}</h1>
        <p className="mt-2 text-sm text-muted">
          Placed {fmt.format(order.createdAt)}. We also emailed you this page&apos;s link: it is how you come back to your order.
        </p>
        <OrderStatusBand status={status} className="mt-6">
          {hint[status]}
        </OrderStatusBand>

        {pay === "failed" && (
          <Notice tone="warning" title="We could not open the card payment page" className="mt-6">
            Nothing was charged. Pay by bank transfer below, or try the card again.
          </Notice>
        )}
        {pay === "off" && (
          <Notice tone="warning" className="mt-6">
            Card payment is not available right now. Please pay by bank transfer below.
          </Notice>
        )}
        {notice && (
          <Notice tone={notice.tone} className="mt-6">
            {notice.text}
          </Notice>
        )}

        {status === "AWAITING_CONFIRMATION" && (
          <Card className={`mt-4 ${statusAccent("brand")}`}>
            <CardBody className="space-y-3">
              <p className="text-sm text-muted">
                Some items are available on request. We usually confirm within a few hours ({SITE.hours}). Then this page and your email show the amount and our account
                number.
              </p>
              <a href={help} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "outline" })}>
                Ask us on WhatsApp
              </a>
            </CardBody>
          </Card>
        )}

        {lastRejected && owing && reported.length === 0 && (
          <Notice tone="warning" title="We could not find your transfer" className="mt-6">
            {lastRejected.rejectedReason} If you have paid, send us the receipt on WhatsApp or tell us again below.
          </Notice>
        )}

        {reported.length > 0 && (
          <Card className={`mt-6 ${statusAccent("warning")}`}>
            <CardBody className="space-y-4">
              <h2 className="text-title">We are checking your transfer{reported.length > 1 ? "s" : ""}</h2>
              <ul className="space-y-3 text-sm">
                {reported.map((p) => (
                  <li key={p.id} className="rounded-md bg-sunken p-3">
                    <p>
                      <strong className="text-strong">{formatNaira(p.amountNgn)}</strong> from &ldquo;{p.payerName}&rdquo;, told us {fmt.format(p.reportedAt ?? p.createdAt)}.{" "}
                      {p.proofUrl ? "Receipt received." : "No receipt yet."}
                    </p>
                    {!p.proofUrl && (
                      <div className="mt-3">
                        <ReportTransfer orderNumber={order.orderNumber} token={token} defaultAmount={p.amountNgn} existing={{ paymentId: p.id, payerName: p.payerName ?? "", amountNgn: p.amountNgn }} collapsedLabel="Add the receipt" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">We check our bank account and confirm here and by email, usually within a few hours ({SITE.hours}). Your items stay reserved meanwhile.</p>
            </CardBody>
          </Card>
        )}

        {cardFirst && (
          <Card className="mt-6">
            <CardBody className="space-y-4">
              <h2 className="text-title">Complete your card payment</h2>
              <p className="text-sm text-muted">
                Pay <strong className="text-strong">{formatNaira(balance)}</strong> with your card through Paystack. Your items are held until{" "}
                {order.expiresAt ? fmt.format(order.expiresAt) : "payment"}.
              </p>
              <form action={retryPayment}>
                <input type="hidden" name="orderNumber" value={order.orderNumber} />
                <input type="hidden" name="token" value={token} />
                <Button type="submit" variant="primary" size="lg">
                  Pay now
                </Button>
              </form>
              <p className="text-xs text-muted">Already paid? This page checks with Paystack by itself. Prefer a bank transfer? Our account is below.</p>
            </CardBody>
          </Card>
        )}

        {owing && bank && (
          <Panel id="pay" className="mt-6 scroll-mt-24 space-y-5 p-6">
            <div>
              <h2 className="text-title">{received.length > 0 ? "Pay the rest by bank transfer" : "Pay by bank transfer"}</h2>
              <p className="mt-1 text-sm text-on-chassis-muted">
                Transfer from any bank app.
                {status === "PENDING_PAYMENT" && order.expiresAt ? ` Your items are held until ${fmt.format(order.expiresAt)}.` : ""}
              </p>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="font-display text-micro uppercase text-on-chassis-muted">Amount</dt>
                <dd className="mt-1 flex items-center gap-3">
                  <Price amount={balance} size="lg" onChassis />
                  <CopyButton value={String(balance)} label="amount" />
                </dd>
              </div>
              <div>
                <dt className="font-display text-micro uppercase text-on-chassis-muted">Bank</dt>
                <dd className="mt-1 text-lg font-semibold text-white">{bank.bankName}</dd>
              </div>
              <div>
                <dt className="font-display text-micro uppercase text-on-chassis-muted">Account number</dt>
                <dd className="mt-1 flex items-center gap-3">
                  <span className="numeric text-2xl font-bold tracking-wide text-white">{bank.accountNumber}</span>
                  <CopyButton value={bank.accountNumber} label="account number" />
                </dd>
              </div>
              <div>
                <dt className="font-display text-micro uppercase text-on-chassis-muted">Account name</dt>
                <dd className="mt-1 text-lg font-semibold text-white">{bank.accountName}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-display text-micro uppercase text-on-chassis-muted">Narration (remark)</dt>
                <dd className="mt-1 flex items-center gap-3">
                  <span className="font-mono text-lg font-semibold text-white">{order.orderNumber}</span>
                  <CopyButton value={order.orderNumber} label="order number" />
                </dd>
              </div>
            </dl>
            <ul className="list-disc space-y-1 pl-5 text-sm text-on-chassis-muted">
              <li>
                When you type the account number, your bank app must show <strong className="text-white">{bank.accountName}</strong>. If it shows another name, stop.
              </li>
              <li>Our account number does not change. If anyone sends you a different account, on WhatsApp or by phone, do not pay: call us on {SITE.phones[0]}.</li>
              <li>A bank may limit how much you can send in a day. You can pay in more than one transfer: tell us about each one.</li>
            </ul>
          </Panel>
        )}

        {owing && (
          <Card className="mt-4">
            <CardBody className="space-y-4">
              <div>
                <h2 className="text-title">{reported.length > 0 ? "Made another transfer?" : "Paid? Tell us"}</h2>
                <p className="mt-1 text-sm text-muted">So we can find your money quickly. You can add the receipt now or later.</p>
              </div>
              <ReportTransfer
                orderNumber={order.orderNumber}
                token={token}
                defaultAmount={balance}
                primary={!cardFirst && reported.length === 0}
                collapsedLabel={reported.length > 0 ? "Tell us about another transfer" : undefined}
              />
              <div className="flex flex-wrap gap-3">
                <a href={receiptOnWhatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "link" })}>
                  Or send the receipt on WhatsApp
                </a>
                {card && !cardFirst && status === "PENDING_PAYMENT" && (
                  <form action={retryPayment}>
                    <input type="hidden" name="orderNumber" value={order.orderNumber} />
                    <input type="hidden" name="token" value={token} />
                    <Button type="submit" variant="link">
                      Pay with card instead
                    </Button>
                  </form>
                )}
              </div>
            </CardBody>
          </Card>
        )}

        {status === "CANCELLED" && order.amountPaidNgn === 0 && reported.length === 0 && (
          <Card className="mt-6">
            <CardBody className="space-y-4">
              <h2 className="text-title">Already transferred the money?</h2>
              <p className="text-sm text-muted">Tell us, and we will match your payment and contact you. Please do not pay again.</p>
              <ReportTransfer orderNumber={order.orderNumber} token={token} defaultAmount={order.totalNgn} collapsedLabel="I had already paid" />
            </CardBody>
          </Card>
        )}

        {received.length > 0 && (
          <Card className={`mt-6 ${statusAccent("positive")}`}>
            <CardBody>
              <h2 className="text-title">Payments received</h2>
              <ul className="mt-3 divide-y divide-line text-sm">
                {received.map((p) => (
                  <li key={p.id} className="flex justify-between gap-4 py-2">
                    <span>
                      {fmt.format(p.receivedAt ?? p.confirmedAt ?? p.createdAt)} · {p.method === "PAYSTACK" ? "Card" : "Bank transfer"}
                    </span>
                    <span className="numeric font-semibold text-strong">{formatNaira(p.receivedNgn ?? p.amountNgn)}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}

        <Card className="mt-6">
          <CardBody>
            <h2 className="text-title">Your items</h2>
            <ul className="mt-3 divide-y divide-line text-sm">
              {order.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-4 py-2">
                  <span>
                    {i.name} <span className="text-muted">× {i.quantity}</span>
                    {i.onRequest && status === "AWAITING_CONFIRMATION" && <span className="block text-xs text-muted">Available on request: price to be confirmed</span>}
                  </span>
                  <span className="numeric">{formatNaira(i.unitPriceNgn * i.quantity)}</span>
                </li>
              ))}
              {order.charges.map((c) => (
                <li key={c.id} className="flex justify-between gap-4 py-2">
                  <span>{c.label}</span>
                  <span className="numeric">{formatNaira(c.amountNgn)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t border-line pt-3">
              <div className="flex justify-between font-semibold">
                <span>Total</span>
                <span className="numeric">{formatNaira(order.totalNgn)}</span>
              </div>
              {order.amountPaidNgn > 0 && (
                <>
                  <div className="flex justify-between text-sm text-muted">
                    <span>Paid</span>
                    <span className="numeric">{formatNaira(order.amountPaidNgn)}</span>
                  </div>
                  <div className={`flex justify-between text-sm font-semibold ${owing ? statusInk("warning") : ""}`}>
                    <span>{balance >= 0 ? "Still to pay" : "Overpaid"}</span>
                    <span className="numeric">{formatNaira(Math.abs(balance))}</span>
                  </div>
                </>
              )}
            </div>
            <p className="mt-4 text-sm text-muted">
              {order.fulfilment === "PICKUP"
                ? `Collect from ${SITE.address}. ${SITE.hours} Bring your order number.`
                : `Delivery to ${[order.deliveryAddress, order.deliveryArea, order.deliveryState].filter(Boolean).join(", ")}. We agree the delivery cost with you on WhatsApp before dispatch; it is paid separately.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href={invoicePath(order.orderNumber)} className={buttonClass({ variant: "outline", size: "sm" })}>
                {balance > 0 && status !== "CANCELLED" ? "Invoice (PDF)" : "Receipt (PDF)"}
              </Link>
              {order.fulfilment !== "PICKUP" && status !== "CANCELLED" && (
                <a
                  href={whatsappLink(`Hello ${SITE.shortName}, about delivery for my order ${order.orderNumber} to ${order.deliveryArea ?? ""}, ${order.deliveryState ?? ""}. How much is delivery?`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass({ variant: "outline", size: "sm" })}
                >
                  Agree delivery on WhatsApp
                </a>
              )}
            </div>
          </CardBody>
        </Card>

        {order.events.length > 0 && (
          <div className="mt-6">
            <Eyebrow>Progress</Eyebrow>
            <ol className="mt-3 space-y-2 text-sm">
              {/* Status changes only: the notes on other events are written for staff. */}
              {order.events
                .filter((e) => e.from !== e.to)
                .map((e) => (
                  <li key={e.id} className="flex items-center gap-3">
                    <StatusDot tone={STATUS_TONE[e.to as OrderStatus]} />
                    <span className="numeric w-40 shrink-0 text-muted">{fmt.format(e.createdAt)}</span>
                    <span>{STATUS_LABEL[e.to as OrderStatus]}</span>
                  </li>
                ))}
            </ol>
          </div>
        )}

        <div className="mt-8 flex flex-wrap gap-3">
          <a href={help} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "outline" })}>
            Message us about this order
          </a>
        </div>
      </Container>
    </Section>
  );
}
