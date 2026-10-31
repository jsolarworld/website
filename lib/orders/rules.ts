import { createHmac, timingSafeEqual } from "node:crypto";

/** Money, order numbers, access tokens and the status machine. Pure, so every rule here is unit-tested. */

/** Whole naira to kobo, the unit Paystack expects. */
export const toKobo = (naira: number): number => Math.round(naira * 100);

export function orderTotals(lines: { unitPriceNgn: number; quantity: number }[], deliveryFeeNgn = 0, taxNgn = 0) {
  const subtotalNgn = lines.reduce((sum, l) => sum + l.unitPriceNgn * l.quantity, 0);
  return { subtotalNgn, deliveryFeeNgn, taxNgn, totalNgn: subtotalNgn + deliveryFeeNgn + taxNgn };
}

// No 0/O/1/I: an order number is read aloud over the phone and typed from a screenshot.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export function makeOrderNumber(random: (max: number) => number): string {
  return "JSW-" + Array.from({ length: 7 }, () => ALPHABET[random(ALPHABET.length)]).join("");
}
export const normalizeOrderNumber = (input: string): string => input.trim().toUpperCase().replace(/\s+/g, "");

/**
 * A link token that proves someone was given the order link (at checkout, or after checking phone/email).
 * HMAC of the order number with the server secret; the order number alone is not enough to view an order.
 */
export function orderToken(orderNumber: string, secret: string): string {
  return createHmac("sha256", secret).update(`order:${orderNumber}`).digest("base64url").slice(0, 24);
}
export function verifyOrderToken(orderNumber: string, token: string | undefined | null, secret: string): boolean {
  if (!token) return false;
  const expected = Buffer.from(orderToken(orderNumber, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type OrderStatus =
  | "AWAITING_CONFIRMATION"
  | "PENDING_PAYMENT"
  | "PAID"
  | "PROCESSING"
  | "READY_FOR_PICKUP"
  | "OUT_FOR_DELIVERY"
  | "COMPLETED"
  | "CANCELLED"
  | "REFUNDED";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  AWAITING_CONFIRMATION: "Checking availability",
  PENDING_PAYMENT: "Waiting for payment",
  PAID: "Paid",
  PROCESSING: "Being prepared",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

/**
 * The colour of each status, the same on every page, invoice and receipt (components/ui/status.tsx):
 * navy = we are working on it, ember = the customer must act (pay), green = done or money in, red = cancelled,
 * slate = closed. Gold is never a status: it is the primary action.
 */
export const STATUS_TONE: Record<OrderStatus, "positive" | "brand" | "warning" | "danger" | "neutral"> = {
  AWAITING_CONFIRMATION: "brand",
  PENDING_PAYMENT: "warning",
  PAID: "positive",
  PROCESSING: "brand",
  READY_FOR_PICKUP: "positive",
  OUT_FOR_DELIVERY: "brand",
  COMPLETED: "positive",
  CANCELLED: "danger",
  REFUNDED: "neutral",
};

/** The colour of each payment state: ember = staff must check the bank, green = in, red = not found or failed. */
export const PAYMENT_TONE: Record<string, "positive" | "warning" | "danger" | "neutral"> = {
  PENDING: "neutral",
  REPORTED: "warning",
  PROOF_SUBMITTED: "warning",
  CONFIRMED: "positive",
  REJECTED: "danger",
  FAILED: "danger",
  REFUNDED: "neutral",
};

// PRD 6.3. Payment moves an order to PAID only through the payment paths, never by a manual status pick; an order
// waiting for confirmation moves on only through the confirm form (prices checked, stock reserved).
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  AWAITING_CONFIRMATION: ["CANCELLED"],
  PENDING_PAYMENT: ["CANCELLED"],
  PAID: ["PROCESSING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "REFUNDED"],
  PROCESSING: ["READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "REFUNDED"],
  READY_FOR_PICKUP: ["COMPLETED", "REFUNDED"],
  OUT_FOR_DELIVERY: ["COMPLETED", "REFUNDED"],
  COMPLETED: ["REFUNDED"],
  CANCELLED: [],
  REFUNDED: [],
};
export const nextStatuses = (from: OrderStatus): OrderStatus[] => NEXT[from];
export const canTransition = (from: OrderStatus, to: OrderStatus): boolean => NEXT[from].includes(to);

/** Statuses in which the reserved stock has been released back to the shelf. */
export const RELEASES_STOCK = new Set<OrderStatus>(["CANCELLED"]);

// ─── Money owed and paid ─────────────────────────────────────────────────────

/** Orders whose amount can still change (charges added or removed) and still take payments. */
export const OPEN_FOR_CHARGES = new Set<OrderStatus>(["AWAITING_CONFIRMATION", "PENDING_PAYMENT", "PAID", "PROCESSING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"]);

/** Bank transfers the customer has reported and staff have not yet checked. PROOF_SUBMITTED is the old name. */
export const REPORTED_STATES = ["REPORTED", "PROOF_SUBMITTED"] as const;
export const isReported = (status: string) => (REPORTED_STATES as readonly string[]).includes(status);

/** Everything the customer owes and has paid, from the item snapshots, the charges and the confirmed payments. */
export function orderMoney(
  items: { unitPriceNgn: number; quantity: number }[],
  charges: { kind: string; amountNgn: number }[],
  paidNgn: number,
  taxNgn = 0,
) {
  const subtotalNgn = items.reduce((sum, l) => sum + l.unitPriceNgn * l.quantity, 0);
  const chargesNgn = charges.reduce((sum, c) => sum + c.amountNgn, 0);
  const deliveryFeeNgn = charges.filter((c) => c.kind === "DELIVERY").reduce((sum, c) => sum + c.amountNgn, 0);
  const totalNgn = subtotalNgn + chargesNgn + taxNgn;
  return { subtotalNgn, chargesNgn, deliveryFeeNgn, taxNgn, totalNgn, paidNgn, balanceNgn: totalNgn - paidNgn };
}

export type PaymentOutcome =
  /** Waiting for payment, and this payment covers what was owed: the order becomes Paid. */
  | "paid"
  /** Waiting for payment, and some is still owed: a part payment. */
  | "part"
  /** Already paid or further along (e.g. a delivery charge added later): the money is recorded, the status stays. */
  | "recorded"
  /** The order was cancelled (the hold ran out) and this payment covers it: try to take the stock back. */
  | "late"
  /** The order was cancelled and this payment does not cover it: staff must contact the customer. */
  | "late-part";

/** What a confirmed payment does to an order. Pure, so every path is tested. */
export function applyPayment(order: { status: OrderStatus; totalNgn: number; amountPaidNgn: number }, receivedNgn: number) {
  const paidNgn = order.amountPaidNgn + receivedNgn;
  const balanceNgn = order.totalNgn - paidNgn;
  const covered = balanceNgn <= 0;
  let outcome: PaymentOutcome;
  if (order.status === "PENDING_PAYMENT") outcome = covered ? "paid" : "part";
  else if (order.status === "CANCELLED") outcome = covered ? "late" : "late-part";
  else outcome = "recorded";
  return { outcome, paidNgn, balanceNgn, overpaidNgn: Math.max(0, -balanceNgn) };
}

/** An unpaid order is cancelled once its hold runs out, but never once any money has been confirmed on it. */
export function isExpired(order: { status: OrderStatus; expiresAt: Date | null; amountPaidNgn: number }, now: Date): boolean {
  return order.status === "PENDING_PAYMENT" && order.amountPaidNgn === 0 && order.expiresAt !== null && order.expiresAt < now;
}

/** Reporting a transfer gives staff time to check the bank: the hold becomes at least `hours` from now. */
export function holdAfterReport(current: Date | null, now: Date, hours: number): Date {
  const extended = new Date(now.getTime() + hours * 3_600_000);
  return current && current > extended ? current : extended;
}

export const hoursFrom = (now: Date, hours: number) => new Date(now.getTime() + hours * 3_600_000);
