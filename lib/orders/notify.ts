import "server-only";
import { after } from "next/server";
import { rolesWith, type Permission } from "../admin/permissions";
import { db } from "../db";
import { SALES_FROM, sendEmail } from "../email";
import { getBank, type BankDetails } from "../settings";
import { SITE } from "../site";
import * as mail from "./emails";
import { orderToken, type OrderStatus } from "./rules";

/**
 * Order emails, sent after the response through Next's `after`, so a slow email never slows the page and is never
 * frozen half-way on Vercel (a promise nobody waits for is: see the reset-password note in lib/auth.ts).
 * A failed email is logged and never breaks the order flow.
 */

export type OrderNotice =
  | { kind: "placed" }
  | { kind: "confirmed"; changes: string[] }
  | { kind: "payment"; receivedNgn: number }
  | { kind: "not-found"; reason: string }
  | { kind: "charge"; label: string; amountNgn: number }
  | { kind: "status"; to: OrderStatus; note?: string | null }
  | { kind: "expired" }
  | { kind: "reported"; payerName: string; amountNgn: number; hasReceipt: boolean };

export function notifyOrder(orderId: string, notice: OrderNotice) {
  after(async () => {
    try {
      await send(orderId, notice);
    } catch (e) {
      console.error(`[order email failed] ${notice.kind}`, e instanceof Error ? e.message : e);
    }
  });
}

const SHOP: mail.MailShop = { name: SITE.name, address: SITE.address, hours: SITE.hours, phones: SITE.phones };

/** Staff who should hear about an order event: everyone whose role has the permission, plus ORDER_ALERT_EMAILS. */
async function staffEmails(permission: Permission): Promise<string[]> {
  const users = await db.user.findMany({ where: { role: { in: rolesWith(permission) } }, select: { email: true } });
  const extra = (process.env.ORDER_ALERT_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([...users.map((u) => u.email.toLowerCase()), ...extra])];
}

/** Order emails come from the sales desk (SALES_FROM); `null` sends from the usual EMAIL_FROM. */
async function sendAll(to: string[], m: mail.Mail, from: string | null = SALES_FROM) {
  for (const address of to) await sendEmail({ to: address, subject: m.subject, text: m.text, html: m.html, from: from ?? undefined });
}

async function send(orderId: string, notice: OrderNotice) {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true, charges: { orderBy: { createdAt: "asc" } } } });
  if (!order) return;
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  const o: mail.MailOrder = {
    orderNumber: order.orderNumber,
    fullName: order.fullName,
    phone: order.phone,
    email: order.email,
    link: `${SITE.url}/order/${order.orderNumber}?t=${orderToken(order.orderNumber, secret)}`,
    status: order.status as OrderStatus,
    fulfilment: order.fulfilment,
    deliveryPlace: [order.deliveryAddress, order.deliveryArea, order.deliveryState].filter(Boolean).join(", ") || null,
    paymentMethod: order.paymentMethod,
    items: order.items,
    charges: order.charges,
    totalNgn: order.totalNgn,
    paidNgn: order.amountPaidNgn,
    balanceNgn: order.totalNgn - order.amountPaidNgn,
    expiresAt: order.expiresAt,
  };
  const admin = `${SITE.url}/admin/orders/${order.id}`;
  const customer = (m: mail.Mail | null) => (m ? sendAll([order.email], m) : Promise.resolve());

  switch (notice.kind) {
    case "placed": {
      await customer(mail.orderPlaced(o, await getBank(), SHOP));
      await sendAll(await staffEmails("orders:read"), mail.staffNewOrder(o, admin));
      return;
    }
    case "confirmed":
      return customer(mail.orderConfirmed(o, await getBank(), SHOP, notice.changes));
    case "payment":
      return customer(mail.paymentReceived(o, SHOP, notice.receivedNgn));
    case "not-found":
      return customer(mail.transferNotFound(o, SHOP, notice.reason));
    case "charge":
      return customer(mail.chargeAdded(o, await getBank(), SHOP, notice));
    case "status":
      return customer(mail.statusChanged(o, SHOP, notice.to, notice.note));
    case "expired":
      return customer(mail.orderExpired(o, SHOP));
    case "reported":
      return sendAll(await staffEmails("payments:confirm"), mail.staffTransferReported(o, admin, notice));
  }
}

/** Tell every owner that the account customers pay into was changed, and by whom. */
export function notifyBankChanged(before: BankDetails, afterBank: BankDetails, actorName: string) {
  after(async () => {
    try {
      const owners = await db.user.findMany({ where: { role: "OWNER" }, select: { email: true } });
      await sendAll(
        owners.map((u) => u.email),
        mail.ownersBankChanged(before, afterBank, actorName, new Date()),
        null, // a security alert, not a sales email: the usual sender
      );
    } catch (e) {
      console.error("[bank change email failed]", e instanceof Error ? e.message : e);
    }
  });
}
