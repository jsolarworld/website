import { renderMail, type Mail, type MailBlock, type MailContent, type MailRow } from "../email-layout";
import { SITE, formatNaira, whatsappLink } from "../site";
import { STATUS_LABEL, STATUS_TONE, type OrderStatus } from "./rules";

/**
 * Every order email, for customers and staff. Pure (no database, no sending), so the wording that tells people where
 * to send money is tested. Each one is written once as blocks and sent as designed HTML with a plain-text copy
 * (lib/email-layout.ts); the colour at the top is the order's status colour, as on the order page.
 */

export type { Mail };

export interface MailBank {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface MailShop {
  name: string;
  address: string;
  hours: string;
  /** Display numbers, e.g. "09044871185". The first one is printed in the fraud warning. */
  phones: readonly string[];
}

export interface MailOrder {
  orderNumber: string;
  fullName: string;
  /** For staff emails. */
  phone?: string;
  email?: string;
  /** The customer's own order link (it carries the access token). */
  link: string;
  status: OrderStatus;
  fulfilment: "PICKUP" | "LAGOS_DELIVERY" | "INTERSTATE_DELIVERY";
  deliveryPlace: string | null;
  paymentMethod: "BANK_TRANSFER" | "PAYSTACK";
  items: { name: string; quantity: number; unitPriceNgn: number }[];
  charges: { label: string; amountNgn: number }[];
  totalNgn: number;
  paidNgn: number;
  balanceNgn: number;
  expiresAt: Date | null;
}

const when = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
export const lagosTime = (d: Date) => when.format(d);

const firstName = (full: string) => full.trim().split(/\s+/)[0] || full;
const hello = (o: MailOrder): MailBlock => ({ type: "p", text: `Hello ${firstName(o.fullName)},` });
const p = (text: string, muted?: boolean): MailBlock => ({ type: "p", text, muted });
const orderButton = (o: MailOrder, label = "Open your order page"): MailBlock => ({ type: "button", label, href: o.link });
const ref = (o: MailOrder) => `Order ${o.orderNumber}`;

function customer(o: MailOrder, m: Omit<MailContent, "audience" | "reference">): Mail {
  return renderMail({ ...m, reference: ref(o), audience: "customer" });
}

/** The items, any charges, the total and (after a part payment) what is still to pay. */
function itemRows(o: MailOrder, title = "Your order"): MailBlock {
  const rows: MailRow[] = o.items.map((i) => ({ label: `${i.name} × ${i.quantity}`, value: formatNaira(i.unitPriceNgn * i.quantity) }));
  for (const c of o.charges) rows.push({ label: c.label, value: formatNaira(c.amountNgn) });
  rows.push({ label: "Total", value: formatNaira(o.totalNgn), strong: true, rule: true });
  if (o.paidNgn > 0 && o.balanceNgn > 0) {
    rows.push({ label: "Paid so far", value: formatNaira(o.paidNgn), tone: "positive" });
    rows.push({ label: "Still to pay", value: formatNaira(o.balanceNgn), strong: true, tone: "warning" });
  } else if (o.paidNgn > 0) {
    rows.push({ label: "Paid", value: formatNaira(o.paidNgn), strong: true, tone: "positive" });
  }
  return { type: "rows", title, rows };
}

/** The account details, the narration and the warning against fake account numbers. Used in every "please pay" email. */
export function bankBlocks(o: MailOrder, bank: MailBank, shop: MailShop): MailBlock[] {
  return [
    {
      type: "rows",
      title: "Pay by bank transfer",
      stacked: true,
      rows: [
        { label: "Amount to pay", value: formatNaira(o.balanceNgn), big: true },
        { label: "Bank", value: bank.bankName },
        { label: "Account number", value: bank.accountNumber, big: true },
        { label: "Account name", value: bank.accountName },
        { label: "Narration (remark)", value: o.orderNumber },
      ],
    },
    {
      type: "callout",
      tone: "warning",
      title: "Check the name before you pay",
      text:
        `When you type the account number, your bank app must show the name **${bank.accountName}**. ` +
        `Our account number does not change. If anyone sends you a different account, do not pay: call us on **${shop.phones[0]}**.`,
    },
    p(`After you pay, open your order page and press “I have made the transfer”, so we can check it quickly.`),
    orderButton(o),
  ];
}

function fulfilmentLine(o: MailOrder, shop: MailShop): MailBlock {
  if (o.fulfilment === "PICKUP") return p(`**Collection:** from our shop, ${shop.address}. ${shop.hours} Bring your order number, ${o.orderNumber}.`);
  return p(`**Delivery** to ${o.deliveryPlace ?? "your address"}. We agree the delivery cost with you on WhatsApp before dispatch; it is paid separately.`);
}

// ─── Customer emails ─────────────────────────────────────────────────────────

export function orderPlaced(o: MailOrder, bank: MailBank, shop: MailShop): Mail {
  if (o.status === "AWAITING_CONFIRMATION") {
    return customer(o, {
      subject: `Order ${o.orderNumber}: we are checking availability`,
      preheader: "Please do not pay yet. We will send you the amount and our account details once we confirm.",
      status: { tone: STATUS_TONE.AWAITING_CONFIRMATION, label: STATUS_LABEL.AWAITING_CONFIRMATION },
      heading: "Thank you. We are checking your order.",
      blocks: [
        hello(o),
        p(`Thank you for your order **${o.orderNumber}**. Some items are available on request, so we first confirm that we have them and the price.`),
        {
          type: "callout",
          tone: "brand",
          title: "Please do not pay yet",
          text: `We will send you our account details once your order is confirmed, usually within a few hours. Our hours: ${shop.hours}`,
        },
        itemRows(o),
        fulfilmentLine(o, shop),
        orderButton(o, "View your order"),
      ],
    });
  }
  if (o.paymentMethod === "PAYSTACK") {
    return customer(o, {
      subject: `Order ${o.orderNumber}: complete your payment`,
      preheader: `Pay ${formatNaira(o.balanceNgn)} by card on your order page.`,
      status: { tone: STATUS_TONE.PENDING_PAYMENT, label: STATUS_LABEL.PENDING_PAYMENT },
      heading: "One more step: payment",
      blocks: [
        hello(o),
        p(`Thank you for your order **${o.orderNumber}**. If you have not finished paying, open your order page and press “Pay now”.`),
        orderButton(o),
        itemRows(o),
        fulfilmentLine(o, shop),
      ],
    });
  }
  return customer(o, {
    subject: `Order ${o.orderNumber}: please pay ${formatNaira(o.balanceNgn)} by bank transfer`,
    preheader: `Pay ${formatNaira(o.balanceNgn)} to ${bank.bankName} ${bank.accountNumber} (${bank.accountName}). Narration: ${o.orderNumber}.`,
    status: { tone: STATUS_TONE.PENDING_PAYMENT, label: STATUS_LABEL.PENDING_PAYMENT },
    heading: `Please pay ${formatNaira(o.balanceNgn)} by bank transfer`,
    blocks: [
      hello(o),
      p(`Thank you for your order **${o.orderNumber}**.${o.expiresAt ? ` We hold your items until **${lagosTime(o.expiresAt)}**.` : ""}`),
      ...bankBlocks(o, bank, shop),
      itemRows(o),
      fulfilmentLine(o, shop),
    ],
  });
}

export function orderConfirmed(o: MailOrder, bank: MailBank, shop: MailShop, changes: string[]): Mail {
  const deadline = o.expiresAt ? ` Please pay by **${lagosTime(o.expiresAt)}**; after that the items may be sold.` : "";
  const blocks: MailBlock[] = [hello(o), p(`Good news: we have everything for order **${o.orderNumber}**.${deadline}`)];
  if (changes.length) blocks.push({ type: "list", title: "What changed since you ordered", items: changes });
  if (o.paymentMethod === "PAYSTACK") blocks.push(p("You can pay by card on your order page, or by bank transfer:"));
  blocks.push(...bankBlocks(o, bank, shop), itemRows(o));
  return customer(o, {
    subject: `Order ${o.orderNumber} confirmed: please pay ${formatNaira(o.balanceNgn)}`,
    preheader: `We have everything for your order. Pay ${formatNaira(o.balanceNgn)} to ${bank.bankName} ${bank.accountNumber}.`,
    status: { tone: STATUS_TONE.PENDING_PAYMENT, label: "Confirmed: waiting for payment" },
    heading: `Order confirmed: please pay ${formatNaira(o.balanceNgn)}`,
    blocks,
  });
}

export function paymentReceived(o: MailOrder, shop: MailShop, receivedNgn: number): Mail {
  if (o.balanceNgn > 0) {
    return customer(o, {
      subject: `Order ${o.orderNumber}: we received ${formatNaira(receivedNgn)}`,
      preheader: `${formatNaira(o.balanceNgn)} is still to pay.`,
      status: { tone: "warning", label: "Part paid" },
      heading: `We received ${formatNaira(receivedNgn)}`,
      blocks: [
        hello(o),
        p(`We received **${formatNaira(receivedNgn)}** for order **${o.orderNumber}**. **${formatNaira(o.balanceNgn)}** is still to pay.`),
        p(`Pay it to the same account, then press “I have made the transfer” again on your order page.`),
        orderButton(o),
        itemRows(o),
      ],
    });
  }
  const next =
    o.fulfilment === "PICKUP"
      ? `You can collect your items from ${shop.address}. ${shop.hours} Bring your order number, ${o.orderNumber}. We will message you if anything needs preparing first.`
      : `We will contact you on WhatsApp to agree the delivery cost and the day. Delivery is paid separately.`;
  return customer(o, {
    subject: `Payment received for order ${o.orderNumber}`,
    preheader: `Order ${o.orderNumber} is fully paid. Thank you.`,
    status: { tone: STATUS_TONE.PAID, label: STATUS_LABEL.PAID },
    heading: "Payment received. Thank you!",
    blocks: [
      hello(o),
      p(`We received **${formatNaira(receivedNgn)}**. Order **${o.orderNumber}** is fully paid.`),
      { type: "callout", tone: "positive", title: "What happens next", text: next },
      itemRows(o),
      orderButton(o, "View your order and receipt"),
    ],
  });
}

export function transferNotFound(o: MailOrder, shop: MailShop, reason: string): Mail {
  const hold = o.expiresAt && o.status === "PENDING_PAYMENT" ? ` Your items are held until **${lagosTime(o.expiresAt)}**.` : "";
  return customer(o, {
    subject: `Order ${o.orderNumber}: we could not find your transfer yet`,
    preheader: "We checked our bank account and could not match your transfer. Please send us your receipt.",
    status: { tone: "danger", label: "Transfer not found" },
    heading: "We could not find your transfer yet",
    blocks: [
      hello(o),
      p(`We checked our bank account and could not match your transfer to order **${o.orderNumber}**.`),
      { type: "callout", tone: "danger", title: "What we found", text: reason },
      p(`If you have paid, please send us your receipt on WhatsApp or upload it on your order page, and tell us the name on the account you paid from.${hold}`),
      orderButton(o),
      { type: "link", label: "Send the receipt on WhatsApp", href: whatsappLink(`Hello ${SITE.shortName}, here is my transfer receipt for order ${o.orderNumber}.`) },
      p(`Call us: ${shop.phones.join(" / ")}`, true),
    ],
  });
}

export function chargeAdded(o: MailOrder, bank: MailBank, shop: MailShop, charge: { label: string; amountNgn: number }): Mail {
  return customer(o, {
    subject: `Order ${o.orderNumber}: ${charge.label} (${formatNaira(charge.amountNgn)}) added`,
    preheader: `Please pay ${formatNaira(o.balanceNgn)} to the same account.`,
    status: { tone: "warning", label: "Payment due" },
    heading: `${charge.label}: please pay ${formatNaira(o.balanceNgn)}`,
    blocks: [hello(o), p(`As agreed, we added “${charge.label}” (**${formatNaira(charge.amountNgn)}**) to order **${o.orderNumber}**.`), ...bankBlocks(o, bank, shop), itemRows(o)],
  });
}

const STATUS_NEWS: Partial<Record<OrderStatus, { heading: string; text: (o: MailOrder, shop: MailShop) => string }>> = {
  PROCESSING: { heading: "We are preparing your order", text: () => "We are preparing your order. We will tell you when it is ready." },
  READY_FOR_PICKUP: {
    heading: "Your order is ready",
    text: (o, shop) =>
      o.fulfilment === "PICKUP"
        ? `Your order is ready. Collect it from ${shop.address}. ${shop.hours} Bring your order number, **${o.orderNumber}**.`
        : "Your order is ready to go out. We will contact you about the delivery day.",
  },
  OUT_FOR_DELIVERY: { heading: "Your order is on its way", text: () => "Your order is on its way." },
  COMPLETED: {
    heading: "Thank you for buying from us",
    text: () => "Your order is complete. Keep this email: it shows what you bought, for your warranty.",
  },
  REFUNDED: { heading: "Your order was refunded", text: () => "Your order was refunded. If the money has not reached you, please call us." },
  CANCELLED: { heading: "Your order was cancelled", text: () => "Your order was cancelled. If you already paid, call or message us and we will sort it out." },
};

/** A status change staff made, or null when that status sends no email. */
export function statusChanged(o: MailOrder, shop: MailShop, to: OrderStatus, note?: string | null): Mail | null {
  const news = STATUS_NEWS[to];
  if (!news) return null;
  const blocks: MailBlock[] = [hello(o), p(news.text(o, shop))];
  if (note) blocks.push({ type: "callout", tone: "brand", title: "Note from us", text: note });
  if (to === "COMPLETED") {
    // Every finished order is asked, whatever the customer thinks of us: Google forbids asking only happy customers.
    blocks.push(
      itemRows(o, "What you bought"),
      p("How did we do? A short review on Google helps other buyers choose a shop, and tells us what to do better."),
      { type: "button", label: "Review us on Google", href: SITE.google.reviewUrl },
      { type: "link", label: "View your order", href: o.link },
    );
  } else {
    blocks.push(orderButton(o, "View your order"));
  }
  return customer(o, {
    subject: `Order ${o.orderNumber}: ${STATUS_LABEL[to].toLowerCase()}`,
    preheader: news.heading,
    status: { tone: STATUS_TONE[to], label: STATUS_LABEL[to] },
    heading: news.heading,
    blocks,
  });
}

export function orderExpired(o: MailOrder, shop: MailShop): Mail {
  return customer(o, {
    subject: `Order ${o.orderNumber} was cancelled: payment not received`,
    preheader: "We did not receive payment in time. Already paid? Tell us and we will match it.",
    status: { tone: STATUS_TONE.CANCELLED, label: STATUS_LABEL.CANCELLED },
    heading: "Your order was cancelled",
    blocks: [
      hello(o),
      p(`We did not receive payment for order **${o.orderNumber}** in time, so it was cancelled and the items went back on sale.`),
      {
        type: "callout",
        tone: "brand",
        title: "Already transferred the money?",
        text: `Do not worry: open your order page and press “I have made the transfer”, or send us the receipt on WhatsApp. We will match it.`,
      },
      orderButton(o),
      p(`Call us: ${shop.phones.join(" / ")}`, true),
    ],
  });
}

// ─── Staff emails ────────────────────────────────────────────────────────────

const methodLabel = (o: MailOrder) => (o.paymentMethod === "PAYSTACK" ? "Card (Paystack)" : "Bank transfer");

function customerRows(o: MailOrder): MailBlock {
  const rows: MailRow[] = [{ label: "Customer", value: o.fullName, strong: true }];
  if (o.phone) rows.push({ label: "Phone", value: o.phone });
  if (o.email) rows.push({ label: "Email", value: o.email });
  rows.push({ label: "Pays by", value: methodLabel(o) });
  rows.push({ label: o.fulfilment === "PICKUP" ? "Collection" : "Delivery", value: o.fulfilment === "PICKUP" ? "At the shop" : (o.deliveryPlace ?? "?") });
  return { type: "rows", title: "Customer", rows };
}

export function staffNewOrder(o: MailOrder, adminLink: string): Mail {
  const confirm = o.status === "AWAITING_CONFIRMATION";
  const blocks: MailBlock[] = [];
  if (confirm) {
    blocks.push({
      type: "callout",
      tone: "brand",
      title: "Action needed",
      text: "Some items are available on request. Check you can supply them and the prices, then confirm the order so the customer gets the account details.",
    });
  } else {
    blocks.push(p(`A new order for **${formatNaira(o.totalNgn)}**. The customer pays by ${methodLabel(o).toLowerCase()}.`));
  }
  blocks.push(customerRows(o), itemRows(o, "Items"));
  if (o.fulfilment !== "PICKUP") blocks.push(p("Agree the delivery cost with the customer on WhatsApp, then add it to the order as a charge.", true));
  blocks.push({ type: "button", label: "Open in the admin", href: adminLink });
  return renderMail({
    subject: `${confirm ? "Confirm order" : "New order"} ${o.orderNumber}: ${formatNaira(o.totalNgn)} from ${o.fullName}`,
    preheader: confirm ? "Items on request: confirm availability and prices." : `${o.fullName} · ${methodLabel(o)}`,
    status: confirm ? { tone: "brand", label: "Needs confirming" } : { tone: STATUS_TONE[o.status], label: STATUS_LABEL[o.status] },
    heading: `${confirm ? "Confirm order" : "New order"} ${o.orderNumber}`,
    reference: formatNaira(o.totalNgn),
    blocks,
    audience: "staff",
  });
}

export function staffTransferReported(o: MailOrder, adminLink: string, report: { payerName: string; amountNgn: number; hasReceipt: boolean }): Mail {
  return renderMail({
    subject: `Check the bank: ${formatNaira(report.amountNgn)} from ${report.payerName} (${o.orderNumber})`,
    preheader: `${o.fullName} says they paid ${formatNaira(report.amountNgn)}. Check the bank app before confirming.`,
    status: { tone: "warning", label: "Check the bank" },
    heading: `Check the bank for ${formatNaira(report.amountNgn)}`,
    reference: ref(o),
    blocks: [
      p(`**${o.fullName}** says they transferred **${formatNaira(report.amountNgn)}** for order **${o.orderNumber}**.`),
      {
        type: "rows",
        rows: [
          { label: "Amount they sent", value: formatNaira(report.amountNgn), strong: true },
          { label: "Account name they paid from", value: report.payerName },
          { label: "Amount owed on the order", value: formatNaira(Math.max(0, o.balanceNgn)) },
          { label: "Receipt", value: report.hasReceipt ? "Uploaded" : "None yet" },
        ],
      },
      {
        type: "callout",
        tone: "warning",
        title: "Check the bank app, not the receipt",
        text: "A receipt can be faked. Confirm only money you can see in the account, then confirm or reject the transfer in the admin.",
      },
      { type: "button", label: "Open in the admin", href: adminLink },
    ],
    audience: "staff",
  });
}

export function ownersBankChanged(before: MailBank, after: MailBank, actorName: string, at: Date): Mail {
  const fmt = (b: MailBank) => `${b.bankName} ${b.accountNumber} (${b.accountName})`;
  return renderMail({
    subject: "The bank account on the website was changed",
    preheader: `${actorName} changed the account customers pay into.`,
    status: { tone: "danger", label: "Security alert" },
    heading: "The bank account on the website was changed",
    blocks: [
      p(`**${actorName}** changed the bank account that customers are told to pay into, on ${lagosTime(at)}.`),
      {
        type: "rows",
        rows: [
          { label: "Before", value: fmt(before) },
          { label: "Now", value: fmt(after), strong: true },
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "Did you expect this?",
        text: "If not, sign in to the admin straight away, put the right account back on the Settings page, and change your password.",
      },
      { type: "button", label: "Open the settings", href: `${SITE.url}/admin/settings` },
    ],
    audience: "staff",
  });
}
