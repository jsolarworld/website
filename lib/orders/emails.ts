import { formatNaira } from "../site";
import { STATUS_LABEL, type OrderStatus } from "./rules";

/**
 * The text of every order email, for customers and staff. Pure (no database, no sending), so the wording that tells
 * people where to send money is tested. Plain text: it reads the same on every phone and is hard to spoof well.
 */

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

export interface Mail {
  subject: string;
  text: string;
}

const when = new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" });
export const lagosTime = (d: Date) => when.format(d);

const firstName = (full: string) => full.trim().split(/\s+/)[0] || full;

function itemsBlock(o: MailOrder): string {
  const lines = o.items.map((i) => `- ${i.name} x ${i.quantity}: ${formatNaira(i.unitPriceNgn * i.quantity)}`);
  for (const c of o.charges) lines.push(`- ${c.label}: ${formatNaira(c.amountNgn)}`);
  lines.push(`Total: ${formatNaira(o.totalNgn)}`);
  if (o.paidNgn > 0) lines.push(`Paid so far: ${formatNaira(o.paidNgn)}`, `Still to pay: ${formatNaira(Math.max(0, o.balanceNgn))}`);
  return lines.join("\n");
}

/** The account details, the narration and the warning against fake account numbers. Used in every "please pay" email. */
export function bankBlock(o: MailOrder, bank: MailBank, shop: MailShop): string {
  return [
    `Amount to pay: ${formatNaira(o.balanceNgn)}`,
    `Bank: ${bank.bankName}`,
    `Account number: ${bank.accountNumber}`,
    `Account name: ${bank.accountName}`,
    `Narration (remark): ${o.orderNumber}`,
    "",
    `When you type the account number, your bank app must show the name ${bank.accountName}. ` +
      `Our account number does not change. If anyone sends you a different account, do not pay: call us on ${shop.phones[0]}.`,
    "",
    `After you pay, open your order page and press "I have made the transfer", so we can check it quickly:`,
    o.link,
  ].join("\n");
}

function fulfilmentLine(o: MailOrder, shop: MailShop): string {
  if (o.fulfilment === "PICKUP") return `Collect from our shop: ${shop.address}. ${shop.hours} Bring your order number, ${o.orderNumber}.`;
  return `Delivery to ${o.deliveryPlace ?? "your address"}. We agree the delivery cost with you on WhatsApp before dispatch; it is paid separately.`;
}

const sign = (shop: MailShop) => `\n\n${shop.name}\n${shop.address}\n${shop.phones.join(" / ")}`;

// ─── Customer emails ─────────────────────────────────────────────────────────

export function orderPlaced(o: MailOrder, bank: MailBank, shop: MailShop): Mail {
  const hello = `Hello ${firstName(o.fullName)},\n\nThank you for your order ${o.orderNumber}.`;
  if (o.status === "AWAITING_CONFIRMATION") {
    return {
      subject: `Order ${o.orderNumber}: we are checking availability`,
      text:
        `${hello} Some items are available on request, so we first confirm that we have them and the price. ` +
        `Please do not pay yet. We will send you our account details once your order is confirmed, usually within a few hours (${shop.hours}).\n\n` +
        `${itemsBlock(o)}\n\n${fulfilmentLine(o, shop)}\n\nYour order page:\n${o.link}${sign(shop)}`,
    };
  }
  if (o.paymentMethod === "PAYSTACK") {
    return {
      subject: `Order ${o.orderNumber}: complete your payment`,
      text: `${hello}\n\n${itemsBlock(o)}\n\nIf you have not finished paying, open your order page and press "Pay now":\n${o.link}\n\n${fulfilmentLine(o, shop)}${sign(shop)}`,
    };
  }
  const deadline = o.expiresAt ? `We hold your items until ${lagosTime(o.expiresAt)}.` : "";
  return {
    subject: `Order ${o.orderNumber}: please pay ${formatNaira(o.balanceNgn)} by bank transfer`,
    text: `${hello} ${deadline}\n\n${bankBlock(o, bank, shop)}\n\nYour order:\n${itemsBlock(o)}\n\n${fulfilmentLine(o, shop)}${sign(shop)}`,
  };
}

export function orderConfirmed(o: MailOrder, bank: MailBank, shop: MailShop, changes: string[]): Mail {
  const changed = changes.length ? `\n\nWhat changed since you ordered:\n${changes.map((c) => `- ${c}`).join("\n")}` : "";
  const deadline = o.expiresAt ? ` Please pay by ${lagosTime(o.expiresAt)}; after that the items may be sold.` : "";
  const how =
    o.paymentMethod === "PAYSTACK"
      ? `Open your order page to pay:\n${o.link}\n\nYou can also pay by bank transfer:\n\n${bankBlock(o, bank, shop)}`
      : bankBlock(o, bank, shop);
  return {
    subject: `Order ${o.orderNumber} confirmed: please pay ${formatNaira(o.balanceNgn)}`,
    text: `Hello ${firstName(o.fullName)},\n\nGood news: we have everything for order ${o.orderNumber}.${deadline}${changed}\n\n${how}\n\nYour order:\n${itemsBlock(o)}${sign(shop)}`,
  };
}

export function paymentReceived(o: MailOrder, shop: MailShop, receivedNgn: number): Mail {
  if (o.balanceNgn > 0) {
    return {
      subject: `Order ${o.orderNumber}: we received ${formatNaira(receivedNgn)}`,
      text:
        `Hello ${firstName(o.fullName)},\n\nWe received ${formatNaira(receivedNgn)} for order ${o.orderNumber}. ` +
        `${formatNaira(o.balanceNgn)} is still to pay. Pay it to the same account, then press "I have made the transfer" again on your order page:\n${o.link}\n\n${itemsBlock(o)}${sign(shop)}`,
    };
  }
  const next =
    o.fulfilment === "PICKUP"
      ? `You can collect your items from ${shop.address}. ${shop.hours} Bring your order number, ${o.orderNumber}. We will message you if anything needs preparing first.`
      : `We will contact you on WhatsApp to agree the delivery cost and the day. Delivery is paid separately.`;
  return {
    subject: `Payment received for order ${o.orderNumber}`,
    text: `Hello ${firstName(o.fullName)},\n\nWe received ${formatNaira(receivedNgn)}. Order ${o.orderNumber} is fully paid. Thank you.\n\n${next}\n\n${itemsBlock(o)}\n\nYour receipt and order page:\n${o.link}${sign(shop)}`,
  };
}

export function transferNotFound(o: MailOrder, shop: MailShop, reason: string): Mail {
  const hold = o.expiresAt && o.status === "PENDING_PAYMENT" ? ` Your items are held until ${lagosTime(o.expiresAt)}.` : "";
  return {
    subject: `Order ${o.orderNumber}: we could not find your transfer yet`,
    text:
      `Hello ${firstName(o.fullName)},\n\nWe checked our bank account and could not match your transfer to order ${o.orderNumber}.\n\nWhat we found: ${reason}\n\n` +
      `If you have paid, please send us your receipt on WhatsApp or upload it on your order page, and tell us the name on the account you paid from.${hold}\n${o.link}\n\nCall us: ${shop.phones.join(" / ")}${sign(shop)}`,
  };
}

export function chargeAdded(o: MailOrder, bank: MailBank, shop: MailShop, charge: { label: string; amountNgn: number }): Mail {
  return {
    subject: `Order ${o.orderNumber}: ${charge.label} (${formatNaira(charge.amountNgn)}) added`,
    text: `Hello ${firstName(o.fullName)},\n\nAs agreed, we added "${charge.label}" (${formatNaira(charge.amountNgn)}) to order ${o.orderNumber}.\n\n${bankBlock(o, bank, shop)}\n\nYour order:\n${itemsBlock(o)}${sign(shop)}`,
  };
}

const STATUS_NEWS: Partial<Record<OrderStatus, (o: MailOrder, shop: MailShop) => string>> = {
  PROCESSING: () => "We are preparing your order.",
  READY_FOR_PICKUP: (o, shop) => `Your order is ready. Collect it from ${shop.address}. ${shop.hours} Bring your order number, ${o.orderNumber}.`,
  OUT_FOR_DELIVERY: () => "Your order is on its way.",
  COMPLETED: () => "Your order is complete. Thank you for buying from us. Keep this email: it shows what you bought, for your warranty.",
  REFUNDED: () => "Your order was refunded. If the money has not reached you within two working days, please call us.",
  CANCELLED: () => "Your order was cancelled. If you already paid, call or message us and we will sort it out.",
};

/** A status change staff made, or null when that status sends no email. */
export function statusChanged(o: MailOrder, shop: MailShop, to: OrderStatus, note?: string | null): Mail | null {
  const news = STATUS_NEWS[to];
  if (!news) return null;
  const extra = note ? `\n\nNote from us: ${note}` : "";
  return {
    subject: `Order ${o.orderNumber}: ${STATUS_LABEL[to].toLowerCase()}`,
    text: `Hello ${firstName(o.fullName)},\n\n${news(o, shop)}${extra}\n\nYour order page:\n${o.link}${sign(shop)}`,
  };
}

export function orderExpired(o: MailOrder, shop: MailShop): Mail {
  return {
    subject: `Order ${o.orderNumber} was cancelled: payment not received`,
    text:
      `Hello ${firstName(o.fullName)},\n\nWe did not receive payment for order ${o.orderNumber} in time, so it was cancelled and the items went back on sale.\n\n` +
      `If you already transferred the money, do not worry: open your order page and press "I have made the transfer", or send us the receipt on WhatsApp. We will match it.\n${o.link}${sign(shop)}`,
  };
}

// ─── Staff emails ────────────────────────────────────────────────────────────

const methodLabel = (o: MailOrder) => (o.paymentMethod === "PAYSTACK" ? "card (Paystack)" : "bank transfer");

export function staffNewOrder(o: MailOrder, adminLink: string): Mail {
  const action =
    o.status === "AWAITING_CONFIRMATION"
      ? "ACTION: some items are available on request. Check you can supply them and the prices, then confirm the order so the customer gets the account details."
      : `The customer pays by ${methodLabel(o)}.`;
  return {
    subject: `${o.status === "AWAITING_CONFIRMATION" ? "Confirm order" : "New order"} ${o.orderNumber}: ${formatNaira(o.totalNgn)} from ${o.fullName}`,
    text: `${action}\n\n${itemsBlock(o)}\n\n${o.fulfilment === "PICKUP" ? "Collects at the shop." : `Delivery to ${o.deliveryPlace ?? "?"}: agree the cost on WhatsApp.`}\n\nOpen in the admin:\n${adminLink}`,
  };
}

export function staffTransferReported(o: MailOrder, adminLink: string, report: { payerName: string; amountNgn: number; hasReceipt: boolean }): Mail {
  return {
    subject: `Check the bank: ${formatNaira(report.amountNgn)} from ${report.payerName} (${o.orderNumber})`,
    text:
      `${o.fullName} says they transferred ${formatNaira(report.amountNgn)} from an account named "${report.payerName}" for order ${o.orderNumber}` +
      `${report.hasReceipt ? " and uploaded a receipt" : ""}. Amount owed: ${formatNaira(Math.max(0, o.balanceNgn))}.\n\n` +
      `Check the bank app, not the receipt: a receipt can be faked. Then confirm or reject it here:\n${adminLink}`,
  };
}

export function ownersBankChanged(before: MailBank, after: MailBank, actorName: string, at: Date): Mail {
  const fmt = (b: MailBank) => `${b.bankName} ${b.accountNumber} (${b.accountName})`;
  return {
    subject: "The bank account on the website was changed",
    text:
      `${actorName} changed the bank account that customers are told to pay into, on ${lagosTime(at)}.\n\nBefore: ${fmt(before)}\nNow: ${fmt(after)}\n\n` +
      `If you did not expect this, sign in to the admin straight away, put the right account back on the Settings page, and change your password.`,
  };
}
