import "server-only";
import { randomInt } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { effectivePrice, orderMode } from "../catalogue";
import { db } from "../db";
import { coverOf } from "../media";
import { getOrderSettings, paystackAvailable } from "../settings";
import { formatNaira } from "../site";
import type { CartLine } from "./cart";
import type { CheckoutInput } from "./checkout-form";
import { notifyOrder } from "./notify";
import type { ConfirmLine, ReceivedInput } from "./payment-form";
import { evaluateVerification, initializeTransaction, verifyTransaction } from "./paystack";
import {
  OPEN_FOR_CHARGES,
  REPORTED_STATES,
  applyPayment,
  canTransition,
  holdAfterReport,
  hoursFrom,
  isReported,
  makeOrderNumber,
  orderMoney,
  orderToken,
  orderTotals,
  verifyOrderToken,
  type OrderStatus,
  type PaymentOutcome,
} from "./rules";

/** A problem the customer or staff member can act on (item sold out, etc.). Everything else is an unexpected error. */
export class OrderError extends Error {}

export function orderSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}
export const tokenFor = (orderNumber: string) => orderToken(orderNumber, orderSecret());
export const tokenOk = (orderNumber: string, token: string | null | undefined) => verifyOrderToken(orderNumber, token, orderSecret());
/** The customer's own pages for an order (relative, so they work on any of the site's addresses). */
export const orderPath = (orderNumber: string) => `/order/${orderNumber}?t=${tokenFor(orderNumber)}`;
export const invoicePath = (orderNumber: string) => `/order/${orderNumber}/invoice?t=${tokenFor(orderNumber)}`;

type Tx = Prisma.TransactionClient;

/** Lock one order row for the rest of the transaction, so two staff members (or a customer and staff) never race. */
const lockOrder = (tx: Tx, orderId: string) => tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ─── The cart ────────────────────────────────────────────────────────────────

export interface CartLineView {
  productId: string;
  quantity: number;
  name: string;
  slug: string;
  unitPriceNgn: number;
  stock: number;
  /** "now" = on the shelf; "request" = available on request, confirmed by staff before payment. */
  mode: "now" | "request";
  available: boolean;
  imageUrl: string | null;
  imageAlt: string;
}

export interface CartView {
  lines: CartLineView[];
  subtotalNgn: number;
  /** True when every line can be ordered as it stands. */
  ok: boolean;
  /** At least one line is "available on request": the order is confirmed by staff before the customer pays. */
  needsConfirmation: boolean;
}

/** The cart with live prices and stock. Lines whose product is gone, unpublished or no longer priced are dropped. */
export async function loadCart(lines: CartLine[]): Promise<CartView> {
  if (lines.length === 0) return { lines: [], subtotalNgn: 0, ok: false, needsConfirmation: false };
  const products = await db.product.findMany({
    where: { id: { in: lines.map((l) => l.productId) }, status: "PUBLISHED" },
    include: { media: { orderBy: { sortOrder: "asc" } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const view: CartLineView[] = [];
  for (const l of lines) {
    const p = byId.get(l.productId);
    const unitPriceNgn = p ? effectivePrice(p) : null;
    if (!p || unitPriceNgn == null) continue;
    const cover = coverOf(p.media);
    view.push({
      productId: p.id,
      quantity: l.quantity,
      name: p.name,
      slug: p.slug,
      unitPriceNgn,
      stock: p.stock,
      mode: p.availableOnRequest ? "request" : "now",
      available: orderMode(p, l.quantity) !== null,
      imageUrl: cover?.url ?? null,
      imageAlt: cover?.alt ?? p.name,
    });
  }
  const { subtotalNgn } = orderTotals(view);
  return { lines: view, subtotalNgn, ok: view.length > 0 && view.every((l) => l.available), needsConfirmation: view.some((l) => l.mode === "request") };
}

// ─── Creating an order ───────────────────────────────────────────────────────

/**
 * Create an order. Prices come from the database, never the client.
 * Everything on the shelf: stock is reserved now (a conditional decrement, so two buyers can never both take the last
 * unit) and the customer pays straight away. Anything "available on request": nothing is reserved and the order waits
 * for staff to confirm availability and price (confirmRequestOrder); the customer is shown no account number until then.
 */
export async function createOrder(lines: CartLine[], input: CheckoutInput) {
  if (lines.length === 0) throw new OrderError("Your cart is empty.");
  const { holdHours } = await getOrderSettings();

  const order = await db.$transaction(
    async (tx) => {
      const products = await tx.product.findMany({ where: { id: { in: lines.map((l) => l.productId) }, status: "PUBLISHED" } });
      const byId = new Map(products.map((p) => [p.id, p]));

      const priced: { productId: string; name: string; unitPriceNgn: number; quantity: number; onRequest: boolean }[] = [];
      for (const l of lines) {
        const p = byId.get(l.productId);
        if (!p) throw new OrderError("An item in your cart is no longer available. Please review your cart.");
        const unitPriceNgn = effectivePrice(p);
        if (unitPriceNgn == null) throw new OrderError(`${p.name} has no price online right now. Please message us to order it.`);
        const mode = orderMode(p, l.quantity);
        if (!mode) throw new OrderError(p.stock > 0 ? `Only ${p.stock} of ${p.name} left.` : `${p.name} is out of stock.`);
        priced.push({ productId: p.id, name: p.name, unitPriceNgn, quantity: l.quantity, onRequest: mode === "request" });
      }
      const requestFirst = priced.some((p) => p.onRequest);

      if (!requestFirst) {
        for (const item of priced) {
          const r = await tx.product.updateMany({ where: { id: item.productId, stock: { gte: item.quantity } }, data: { stock: { decrement: item.quantity } } });
          if (r.count !== 1) throw new OrderError(`${item.name} was just sold out. Please review your cart.`);
        }
      }

      let orderNumber = "";
      for (let i = 0; i < 6; i++) {
        const candidate = makeOrderNumber(randomInt);
        if (!(await tx.order.findUnique({ where: { orderNumber: candidate }, select: { id: true } }))) {
          orderNumber = candidate;
          break;
        }
      }
      if (!orderNumber) throw new Error("Could not allocate an order number");

      const totals = orderTotals(priced);
      const now = new Date();
      const card = input.method === "PAYSTACK";
      return tx.order.create({
        data: {
          orderNumber,
          status: requestFirst ? "AWAITING_CONFIRMATION" : "PENDING_PAYMENT",
          paymentMethod: input.method,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          fulfilment: input.fulfilment,
          deliveryState: input.deliveryState,
          deliveryArea: input.deliveryArea,
          deliveryAddress: input.deliveryAddress,
          landmark: input.landmark,
          notes: input.notes,
          ...totals,
          expiresAt: requestFirst ? null : hoursFrom(now, holdHours),
          termsAcceptedAt: now,
          items: {
            create: priced.map((p) => ({ productId: p.productId, name: p.name, unitPriceNgn: p.unitPriceNgn, quantity: p.quantity, reserved: !requestFirst, onRequest: p.onRequest })),
          },
          // A bank transfer gets its payment row when the customer reports it; a card payment when its page opens.
          payments: card && !requestFirst ? { create: { method: "PAYSTACK", amountNgn: totals.totalNgn, status: "PENDING", reference: `${orderNumber}-${randomInt(1000, 9999)}` } } : undefined,
          events: {
            create: {
              to: requestFirst ? "AWAITING_CONFIRMATION" : "PENDING_PAYMENT",
              note: requestFirst ? "Order sent: some items are available on request, so we check availability and price first" : `Order placed (${card ? "card through Paystack" : "bank transfer"})`,
            },
          },
        },
        include: { payments: true },
      });
    },
    { maxWait: 10_000, timeout: 30_000 },
  );
  notifyOrder(order.id, { kind: "placed" });
  return { order, payment: order.payments[0] ?? null };
}

/**
 * Staff confirm an order that had items "available on request": drop what cannot be supplied, set today's prices,
 * reserve whatever is on the shelf, then start the payment hold and send the customer the account details.
 */
export async function confirmRequestOrder(orderId: string, actor: { id: string; name: string }, lines: ConfirmLine[]): Promise<string[]> {
  const { holdHours } = await getOrderSettings();
  const changes = await db.$transaction(
    async (tx) => {
      await lockOrder(tx, orderId);
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true, charges: true } });
      if (!order) throw new OrderError("Order not found.");
      if (order.status !== "AWAITING_CONFIRMATION") throw new OrderError("This order was already confirmed or cancelled. Reload the page.");

      const changes: string[] = [];
      const kept: { unitPriceNgn: number; quantity: number }[] = [];
      for (const item of order.items) {
        const line = lines.find((l) => l.itemId === item.id);
        if (!line?.keep) {
          await tx.orderItem.delete({ where: { id: item.id } });
          changes.push(`${item.name}: not available, removed from the order`);
          continue;
        }
        if (line.unitPriceNgn !== item.unitPriceNgn) changes.push(`${item.name}: ${formatNaira(line.unitPriceNgn)} each (was ${formatNaira(item.unitPriceNgn)})`);
        // Whatever is on the shelf now is reserved now; what is still "on request" is sourced by the shop.
        const product = await tx.product.findUnique({ where: { id: item.productId }, select: { availableOnRequest: true, stock: true } });
        let reserved = false;
        if (product && !product.availableOnRequest) {
          const r = await tx.product.updateMany({ where: { id: item.productId, stock: { gte: item.quantity } }, data: { stock: { decrement: item.quantity } } });
          if (r.count !== 1) throw new OrderError(`${item.name}: only ${product.stock} on the shelf, the customer wants ${item.quantity}. Untick it, or update the stock first.`);
          reserved = true;
        }
        await tx.orderItem.update({ where: { id: item.id }, data: { unitPriceNgn: line.unitPriceNgn, reserved } });
        kept.push({ unitPriceNgn: line.unitPriceNgn, quantity: item.quantity });
      }
      if (kept.length === 0) throw new OrderError("Keep at least one item. If you cannot supply any of them, cancel the order instead.");

      const money = orderMoney(kept, order.charges, order.amountPaidNgn, order.taxNgn);
      const now = new Date();
      await tx.order.update({
        where: { id: orderId },
        data: { status: "PENDING_PAYMENT", confirmedAt: now, expiresAt: hoursFrom(now, holdHours), subtotalNgn: money.subtotalNgn, deliveryFeeNgn: money.deliveryFeeNgn, totalNgn: money.totalNgn },
      });
      await tx.orderEvent.create({
        data: {
          orderId,
          from: "AWAITING_CONFIRMATION",
          to: "PENDING_PAYMENT",
          actorId: actor.id,
          note: `Availability and prices confirmed by ${actor.name}${changes.length ? `. ${changes.join("; ")}` : ""}. Total ${formatNaira(money.totalNgn)}`,
        },
      });
      return changes;
    },
    { maxWait: 10_000, timeout: 30_000 },
  );
  notifyOrder(orderId, { kind: "confirmed", changes });
  return changes;
}

// ─── Card payments (Paystack, only when switched on) ─────────────────────────

/** Start (or restart) a Paystack payment for what is still owed and return the hosted payment page URL. */
export async function startPaystackPayment(orderId: string, callbackUrl: string): Promise<string> {
  if (!(await paystackAvailable())) throw new OrderError("Card payment is not available right now. Please pay by bank transfer.");
  const order = await db.order.findUnique({ where: { id: orderId }, include: { payments: true } });
  if (!order || order.status !== "PENDING_PAYMENT") throw new OrderError("This order can no longer be paid.");
  const balance = order.totalNgn - order.amountPaidNgn;
  if (balance <= 0) throw new OrderError("There is nothing left to pay on this order.");

  // Reuse the open Paystack payment for this exact amount; otherwise open a fresh reference (a retry, or the amount changed).
  let payment = order.payments.find((p) => p.method === "PAYSTACK" && p.status === "PENDING" && p.amountNgn === balance);
  if (!payment) {
    payment = await db.payment.create({
      data: { orderId, method: "PAYSTACK", amountNgn: balance, status: "PENDING", reference: `${order.orderNumber}-${randomInt(1000, 9999)}-${randomInt(100, 999)}` },
    });
  }
  const init = await initializeTransaction({
    email: order.email,
    amountNgn: payment.amountNgn,
    reference: payment.reference!,
    callbackUrl,
    metadata: { orderNumber: order.orderNumber },
  });
  await db.payment.update({ where: { id: payment.id }, data: { gatewayResponse: { authorization_url: init.authorization_url } as Prisma.InputJsonValue } });
  return init.authorization_url;
}

// ─── Confirming payments ─────────────────────────────────────────────────────

export type ConfirmResult = { result: "already" } | { result: "confirmed"; orderId: string; outcome: PaymentOutcome; receivedNgn: number; balanceNgn: number };

interface ConfirmOpts {
  actorId?: string;
  /** What actually arrived. Defaults to the payment's own amount (Paystack: the verified amount). */
  receivedNgn?: number;
  receivedAt?: Date | null;
  payerName?: string | null;
  bankReference?: string | null;
  gatewayResponse?: Prisma.InputJsonValue;
  note?: string;
}

/**
 * Inside a transaction: mark one payment confirmed and apply its money to the order. Idempotent: the conditional
 * claim means that verifying the same reference twice (or from two tabs) counts the money exactly once.
 */
async function confirmInTx(tx: Tx, paymentId: string, opts: ConfirmOpts): Promise<ConfirmResult> {
  const payment = await tx.payment.findUnique({ where: { id: paymentId } });
  if (!payment) return { result: "already" };
  await lockOrder(tx, payment.orderId);
  const received = opts.receivedNgn ?? payment.amountNgn;
  const now = new Date();
  const claimed = await tx.payment.updateMany({
    where: { id: paymentId, status: { in: ["PENDING", ...REPORTED_STATES] } },
    data: {
      status: "CONFIRMED",
      confirmedAt: now,
      confirmedById: opts.actorId ?? null,
      receivedNgn: received,
      receivedAt: opts.receivedAt ?? now,
      ...(opts.payerName ? { payerName: opts.payerName } : {}),
      ...(opts.bankReference ? { bankReference: opts.bankReference } : {}),
      ...(opts.gatewayResponse ? { gatewayResponse: opts.gatewayResponse } : {}),
    },
  });
  if (claimed.count === 0) return { result: "already" };

  const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId }, include: { items: true } });
  const status = order.status as OrderStatus;
  if (status === "AWAITING_CONFIRMATION") throw new OrderError("Confirm the order's items and prices first, then record the payment.");
  const { outcome, paidNgn, balanceNgn, overpaidNgn } = applyPayment({ status, totalNgn: order.totalNgn, amountPaidNgn: order.amountPaidNgn }, received);
  const over = overpaidNgn > 0 ? ` OVERPAID by ${formatNaira(overpaidNgn)}: refund it or agree with the customer.` : "";
  const base = opts.note ?? "Payment confirmed";
  const event = (from: OrderStatus, to: OrderStatus, note: string) => tx.orderEvent.create({ data: { orderId: order.id, from, to, actorId: opts.actorId ?? null, note } });

  if (outcome === "paid") {
    await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: now, expiresAt: null, amountPaidNgn: paidNgn } });
    await event(status, "PAID", `${base}.${over}`);
  } else if (outcome === "part") {
    // Money is in: the order no longer expires on its own.
    await tx.order.update({ where: { id: order.id }, data: { amountPaidNgn: paidNgn, expiresAt: null } });
    await event(status, status, `${base}: part payment of ${formatNaira(received)}. ${formatNaira(balanceNgn)} still to pay`);
  } else if (outcome === "recorded") {
    await tx.order.update({ where: { id: order.id }, data: { amountPaidNgn: paidNgn } });
    await event(status, status, `${base}: ${formatNaira(received)} received. ${balanceNgn > 0 ? `${formatNaira(balanceNgn)} still to pay` : "Nothing left to pay"}.${over}`);
  } else if (outcome === "late-part") {
    await tx.order.update({ where: { id: order.id }, data: { amountPaidNgn: paidNgn } });
    await event(status, status, `PAID AFTER CANCELLATION: ${formatNaira(received)} received on a cancelled order, ${formatNaira(balanceNgn)} short. Contact the customer (refund, or take the rest and re-order).`);
  } else {
    // "late": the money covers an order that was cancelled when its hold ran out. Try to take the stock back.
    const shelf = await tx.product.findMany({ where: { id: { in: order.items.map((i) => i.productId) } }, select: { id: true, availableOnRequest: true } });
    const onShelf = new Set(shelf.filter((p) => !p.availableOnRequest).map((p) => p.id));
    const taken: { id: string; productId: string; quantity: number }[] = [];
    let short = false;
    for (const item of order.items.filter((i) => onShelf.has(i.productId))) {
      const r = await tx.product.updateMany({ where: { id: item.productId, stock: { gte: item.quantity } }, data: { stock: { decrement: item.quantity } } });
      if (r.count === 1) taken.push(item);
      else short = true;
    }
    if (short) for (const t of taken) await tx.product.update({ where: { id: t.productId }, data: { stock: { increment: t.quantity } } });
    else for (const t of taken) await tx.orderItem.update({ where: { id: t.id }, data: { reserved: true } });
    await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: now, expiresAt: null, amountPaidNgn: paidNgn } });
    await event(
      "CANCELLED",
      "PAID",
      short ? `PAID AFTER EXPIRY and some items are now out of stock: contact the customer (substitute or refund).${over}` : `Paid after the hold expired; stock was re-reserved.${over}`,
    );
  }
  return { result: "confirmed", orderId: order.id, outcome, receivedNgn: received, balanceNgn };
}

/** Customers hear about every confirmed payment except money on an order that stays cancelled (staff call them). */
function afterConfirm(r: ConfirmResult) {
  if (r.result === "confirmed" && r.outcome !== "late-part") notifyOrder(r.orderId, { kind: "payment", receivedNgn: r.receivedNgn });
}

async function inTx(fn: (tx: Tx) => Promise<ConfirmResult>, bankReference?: string | null): Promise<ConfirmResult> {
  try {
    const r = await db.$transaction(fn, { maxWait: 10_000, timeout: 30_000 });
    afterConfirm(r);
    return r;
  } catch (e) {
    if (bankReference && isUniqueViolation(e)) {
      const used = await db.payment.findUnique({ where: { bankReference }, select: { order: { select: { orderNumber: true } } } });
      throw new OrderError(`That bank reference was already recorded${used ? ` on order ${used.order.orderNumber}` : ""}. One transfer can pay for one order only.`);
    }
    throw e;
  }
}

export const confirmPayment = (paymentId: string, opts: ConfirmOpts = {}) => inTx((tx) => confirmInTx(tx, paymentId, opts), opts.bankReference);

/** Staff checked the bank app: the transfer the customer reported is there (for the amount they saw). */
export async function confirmTransfer(paymentId: string, actor: { id: string; name: string }, input: ReceivedInput): Promise<ConfirmResult> {
  const p = await db.payment.findUnique({ where: { id: paymentId }, select: { method: true, status: true } });
  if (!p || p.method !== "BANK_TRANSFER" || !isReported(p.status)) throw new OrderError("This transfer was already checked. Reload the page.");
  return confirmPayment(paymentId, {
    actorId: actor.id,
    receivedNgn: input.receivedNgn,
    receivedAt: input.receivedAt,
    payerName: input.payerName,
    bankReference: input.bankReference,
    note: `Bank transfer of ${formatNaira(input.receivedNgn)} confirmed by ${actor.name}`,
  });
}

/** Staff saw money in the bank for this order that the customer never reported (or paid in at the shop's bank). */
export async function recordTransfer(orderId: string, actor: { id: string; name: string }, input: ReceivedInput): Promise<ConfirmResult> {
  return inTx(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
    if (!order) throw new OrderError("Order not found.");
    if (order.status === "AWAITING_CONFIRMATION") throw new OrderError("Confirm the order's items and prices first, then record the payment.");
    if (order.status === "REFUNDED") throw new OrderError("This order was refunded.");
    const p = await tx.payment.create({ data: { orderId, method: "BANK_TRANSFER", status: "PENDING", amountNgn: input.receivedNgn, payerName: input.payerName } });
    return confirmInTx(tx, p.id, {
      actorId: actor.id,
      receivedNgn: input.receivedNgn,
      receivedAt: input.receivedAt,
      payerName: input.payerName,
      bankReference: input.bankReference,
      note: `Bank transfer of ${formatNaira(input.receivedNgn)} recorded by ${actor.name}`,
    });
  }, input.bankReference);
}

/** Staff could not find a reported transfer in the bank account. The customer is told why and gets time to sort it out. */
export async function rejectTransfer(paymentId: string, actor: { id: string; name: string }, reason: string): Promise<void> {
  const { holdHours } = await getOrderSettings();
  const orderId = await db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!p) throw new OrderError("Payment not found.");
    await lockOrder(tx, p.orderId);
    const r = await tx.payment.updateMany({
      where: { id: paymentId, method: "BANK_TRANSFER", status: { in: [...REPORTED_STATES] } },
      data: { status: "REJECTED", rejectedReason: reason, confirmedById: actor.id, confirmedAt: new Date() },
    });
    if (r.count === 0) throw new OrderError("This transfer was already checked. Reload the page.");
    const order = await tx.order.findUniqueOrThrow({ where: { id: p.orderId } });
    if (order.status === "PENDING_PAYMENT" && order.amountPaidNgn === 0) {
      await tx.order.update({ where: { id: order.id }, data: { expiresAt: holdAfterReport(order.expiresAt, new Date(), holdHours) } });
    }
    await tx.orderEvent.create({
      data: { orderId: order.id, from: order.status, to: order.status, actorId: actor.id, note: `Transfer of ${formatNaira(p.amountNgn)} from "${p.payerName ?? "?"}" not found in the bank account: ${reason}` },
    });
    return order.id;
  });
  notifyOrder(orderId, { kind: "not-found", reason });
}

export type PaymentCheck = { state: "paid" | "pending" | "failed" | "unknown"; orderNumber?: string; reason?: string };

/** Ask Paystack about one payment and apply the result. Safe to call repeatedly, from anywhere. */
export async function verifyPaystackReference(reference: string): Promise<PaymentCheck> {
  const payment = await db.payment.findUnique({ where: { reference }, include: { order: { select: { orderNumber: true } } } });
  if (!payment || payment.method !== "PAYSTACK") return { state: "unknown" };
  const orderNumber = payment.order.orderNumber;
  if (payment.status === "CONFIRMED") return { state: "paid", orderNumber };

  const data = await verifyTransaction(reference);
  const verdict = evaluateVerification({ reference, amountNgn: payment.amountNgn }, data);
  if (verdict.kind === "success") {
    await confirmPayment(payment.id, { gatewayResponse: data as unknown as Prisma.InputJsonValue, note: "Paystack payment verified" });
    return { state: "paid", orderNumber };
  }
  if (verdict.kind === "failed") {
    await db.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED", gatewayResponse: (data ?? {}) as unknown as Prisma.InputJsonValue } });
    return { state: "failed", orderNumber, reason: verdict.reason };
  }
  return { state: "pending", orderNumber };
}

/** Re-check every open Paystack payment on an order (a customer who closed the tab before returning). */
export async function reconcileOrder(orderId: string): Promise<void> {
  const open = await db.payment.findMany({ where: { orderId, method: "PAYSTACK", status: "PENDING", reference: { not: null } }, select: { reference: true } });
  for (const p of open) {
    try {
      await verifyPaystackReference(p.reference!);
    } catch (e) {
      console.error("reconcile failed", p.reference, e);
    }
  }
}

// ─── The customer reports a transfer ─────────────────────────────────────────

const MAX_OPEN_REPORTS = 5;

/**
 * "I have made the transfer": the customer tells us the payer's name and the amount, with or without a receipt.
 * It never marks anything paid. It alerts staff and stretches the hold so they have time to check the bank.
 * `paymentId` updates an earlier report (e.g. adding the receipt); without it, each report is a separate transfer
 * (big orders are often paid in two or three transfers because of bank limits).
 */
export async function reportTransfer(orderNumber: string, input: { payerName: string; amountNgn: number; proofUrl: string | null; paymentId: string | null }): Promise<void> {
  const { reportedHoldHours } = await getOrderSettings();
  const result = await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { orderNumber }, include: { payments: true } });
    if (!order) throw new OrderError("Order not found.");
    await lockOrder(tx, order.id);
    const status = order.status as OrderStatus;
    if (status === "AWAITING_CONFIRMATION") throw new OrderError("We are still checking your order. Please wait for our message with the amount before you pay.");
    if (status === "COMPLETED" || status === "REFUNDED") throw new OrderError("This order is closed. Please message us on WhatsApp.");
    // A cancelled order still takes a report: the customer may have paid just after the hold ran out.
    if (status !== "CANCELLED" && order.totalNgn - order.amountPaidNgn <= 0) throw new OrderError("This order is fully paid. Thank you.");

    const existing = input.paymentId ? order.payments.find((p) => p.id === input.paymentId && p.method === "BANK_TRANSFER" && isReported(p.status)) : undefined;
    const now = new Date();
    let paymentId: string;
    if (existing) {
      await tx.payment.update({ where: { id: existing.id }, data: { payerName: input.payerName, amountNgn: input.amountNgn, ...(input.proofUrl ? { proofUrl: input.proofUrl } : {}) } });
      paymentId = existing.id;
    } else {
      const open = order.payments.filter((p) => p.method === "BANK_TRANSFER" && isReported(p.status)).length;
      if (open >= MAX_OPEN_REPORTS) throw new OrderError("We already have several transfers to check for this order. Please wait for us, or message us on WhatsApp.");
      const p = await tx.payment.create({
        data: { orderId: order.id, method: "BANK_TRANSFER", status: "REPORTED", amountNgn: input.amountNgn, payerName: input.payerName, reportedAt: now, proofUrl: input.proofUrl },
      });
      paymentId = p.id;
    }
    if (status === "PENDING_PAYMENT") await tx.order.update({ where: { id: order.id }, data: { expiresAt: holdAfterReport(order.expiresAt, now, reportedHoldHours) } });
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        from: status,
        to: status,
        note: `${existing ? "Customer updated their transfer" : "Customer says they transferred"} ${formatNaira(input.amountNgn)} from "${input.payerName}"${input.proofUrl ? " and uploaded a receipt" : ""}`,
      },
    });
    return { orderId: order.id, paymentId };
  });
  notifyOrder(result.orderId, { kind: "reported", payerName: input.payerName, amountNgn: input.amountNgn, hasReceipt: Boolean(input.proofUrl) });
}

// ─── Charges added after checkout ────────────────────────────────────────────

/** Recompute an order's totals from its rows, and mark it Paid if money already in now covers it. */
async function retotal(tx: Tx, orderId: string, actorId: string, note: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, charges: true } });
  const money = orderMoney(order.items, order.charges, order.amountPaidNgn, order.taxNgn);
  const settles = order.status === "PENDING_PAYMENT" && order.amountPaidNgn > 0 && money.balanceNgn <= 0;
  await tx.order.update({
    where: { id: orderId },
    data: { subtotalNgn: money.subtotalNgn, deliveryFeeNgn: money.deliveryFeeNgn, totalNgn: money.totalNgn, ...(settles ? { status: "PAID", paidAt: new Date(), expiresAt: null } : {}) },
  });
  await tx.orderEvent.create({ data: { orderId, from: order.status, to: settles ? "PAID" : order.status, actorId, note: `${note}. Total now ${formatNaira(money.totalNgn)}` } });
  return { status: order.status as OrderStatus, balanceNgn: money.balanceNgn };
}

/** Add a charge agreed with the customer (usually the delivery cost agreed on WhatsApp). The customer is emailed the new amount. */
export async function addCharge(orderId: string, actor: { id: string; name: string }, charge: { kind: "DELIVERY" | "INSTALLATION" | "OTHER"; label: string; amountNgn: number }) {
  const r = await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
    if (!order) throw new OrderError("Order not found.");
    if (!OPEN_FOR_CHARGES.has(order.status as OrderStatus)) throw new OrderError("Charges can only be added to an order that is still open.");
    await tx.orderCharge.create({ data: { orderId, kind: charge.kind, label: charge.label, amountNgn: charge.amountNgn, createdById: actor.id } });
    return retotal(tx, orderId, actor.id, `${charge.label} ${formatNaira(charge.amountNgn)} added by ${actor.name}`);
  });
  // An order still being confirmed gets one email, the confirmation, with the final amount.
  if (r.status !== "AWAITING_CONFIRMATION" && r.balanceNgn > 0) notifyOrder(orderId, { kind: "charge", label: charge.label, amountNgn: charge.amountNgn });
}

export async function removeCharge(chargeId: string, actor: { id: string; name: string }) {
  await db.$transaction(async (tx) => {
    const charge = await tx.orderCharge.findUnique({ where: { id: chargeId } });
    if (!charge) throw new OrderError("That charge was already removed.");
    await lockOrder(tx, charge.orderId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: charge.orderId }, select: { status: true } });
    if (!OPEN_FOR_CHARGES.has(order.status as OrderStatus)) throw new OrderError("This order is closed.");
    await tx.orderCharge.delete({ where: { id: chargeId } });
    return retotal(tx, charge.orderId, actor.id, `${charge.label} ${formatNaira(charge.amountNgn)} removed by ${actor.name}`);
  });
}

// ─── Cancelling and expiring ─────────────────────────────────────────────────

/**
 * Cancel an order that is not paid (waiting for payment, or still being confirmed) and put its reserved stock back.
 * Returns false when it was not cancellable. Payments are deliberately left as they are: a transfer that arrives
 * afterwards must still be accepted (see confirmInTx's "late" path) instead of being silently ignored.
 */
export async function cancelUnpaidOrder(orderId: string, opts: { actorId?: string; note: string; expired?: boolean }): Promise<boolean> {
  const done = await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, amountPaidNgn: true } });
    if (!order || (order.status !== "PENDING_PAYMENT" && order.status !== "AWAITING_CONFIRMATION")) return false;
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", expiresAt: null } });
    const items = await tx.orderItem.findMany({ where: { orderId, reserved: true } });
    for (const i of items) {
      await tx.product.update({ where: { id: i.productId }, data: { stock: { increment: i.quantity } } });
      await tx.orderItem.update({ where: { id: i.id }, data: { reserved: false } });
    }
    const refund = order.amountPaidNgn > 0 ? ` ${formatNaira(order.amountPaidNgn)} was already paid: refund it.` : "";
    await tx.orderEvent.create({ data: { orderId, from: order.status, to: "CANCELLED", actorId: opts.actorId ?? null, note: `${opts.note}${refund}` } });
    return true;
  });
  if (done) notifyOrder(orderId, opts.expired ? { kind: "expired" } : { kind: "status", to: "CANCELLED", note: opts.note });
  return done;
}

/**
 * Cancel unpaid orders whose hold has run out. A reported transfer stretches the hold (reportTransfer), and an order
 * with any money in never expires. Before cancelling, open Paystack payments are re-verified: without webhooks this is
 * what catches a customer who paid by card but never came back to the site.
 */
export async function expireStaleOrders(limit = 25): Promise<{ checked: number; cancelled: number }> {
  const stale = await db.order.findMany({
    where: { status: "PENDING_PAYMENT", amountPaidNgn: 0, expiresAt: { lt: new Date() } },
    select: { id: true },
    take: limit,
  });
  let cancelled = 0;
  for (const o of stale) {
    await reconcileOrder(o.id);
    if (await cancelUnpaidOrder(o.id, { note: "Cancelled: not paid in time", expired: true })) cancelled++;
  }
  return { checked: stale.length, cancelled };
}

// ─── Staff status changes ────────────────────────────────────────────────────

export async function changeOrderStatus(orderId: string, to: OrderStatus, actorId: string, note?: string): Promise<string | null> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order) return "Order not found.";
  const from = order.status as OrderStatus;
  if (!canTransition(from, to)) return `An order that is "${from.toLowerCase().replace(/_/g, " ")}" cannot move to "${to.toLowerCase().replace(/_/g, " ")}".`;
  if (to === "CANCELLED") return (await cancelUnpaidOrder(orderId, { actorId, note: note || "Cancelled by staff" })) ? null : "This order is no longer unpaid.";

  const r = await db.order.updateMany({ where: { id: orderId, status: from }, data: { status: to } });
  if (r.count !== 1) return "The order changed while you were working. Reload and try again.";
  await db.orderEvent.create({ data: { orderId, from, to, actorId, note: note || null } });
  notifyOrder(orderId, { kind: "status", to, note });
  return null;
}

// ─── Lookups ─────────────────────────────────────────────────────────────────

export const getOrderByNumber = (orderNumber: string) =>
  db.order.findUnique({
    where: { orderNumber },
    include: { items: true, charges: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "desc" } }, events: { orderBy: { createdAt: "asc" } } },
  });

/** Customer proves they own the order with its number plus the phone or email used at checkout. */
export async function findOrderForCustomer(orderNumber: string, contact: string) {
  const order = await db.order.findUnique({ where: { orderNumber }, select: { orderNumber: true, phone: true, email: true } });
  if (!order) return null;
  const c = contact.trim().toLowerCase();
  const digits = c.replace(/\D/g, "");
  const phoneMatch = digits.length >= 10 && order.phone.replace(/\D/g, "").endsWith(digits.slice(-10));
  return phoneMatch || order.email === c ? order.orderNumber : null;
}
