"use server";

import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { db } from "@/lib/db";
import { parseChargeForm, parseConfirmOrderForm, parseReceivedForm, parseRejectForm } from "@/lib/orders/payment-form";
import type { OrderStatus } from "@/lib/orders/rules";
import {
  OrderError,
  addCharge,
  changeOrderStatus,
  confirmRequestOrder,
  confirmTransfer,
  recordTransfer,
  reconcileOrder,
  rejectTransfer,
  removeCharge,
  type ConfirmResult,
} from "@/lib/orders/service";
import { formatNaira } from "@/lib/site";

export interface OrderActionState {
  error?: string;
  errors?: Record<string, string>;
  message?: string;
}

const done = (id: string, message: string): OrderActionState => {
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/payments");
  return { message };
};

/** Known problems become a message on the form; anything else is logged and reported plainly. */
async function attempt(fn: () => Promise<OrderActionState>): Promise<OrderActionState> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof OrderError) return { error: e.message };
    console.error("admin order action failed", e);
    return { error: "Something went wrong. Reload the page and try again." };
  }
}

function paidMessage(r: ConfirmResult): string {
  if (r.result === "already") return "This payment was already confirmed.";
  const got = formatNaira(r.receivedNgn);
  switch (r.outcome) {
    case "paid":
    case "late":
      return `${got} recorded. The order is now paid${r.balanceNgn < 0 ? `, overpaid by ${formatNaira(-r.balanceNgn)}` : ""}.`;
    case "part":
      return `${got} recorded as a part payment. ${formatNaira(r.balanceNgn)} is still owed.`;
    case "late-part":
      return `${got} recorded on a cancelled order, ${formatNaira(r.balanceNgn)} short. Contact the customer.`;
    default:
      return `${got} recorded.${r.balanceNgn > 0 ? ` ${formatNaira(r.balanceNgn)} still owed.` : ""}`;
  }
}

/** Staff checked the bank app: the transfer the customer reported is there. The only way a transfer counts as paid. */
export async function confirmTransferAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("payments:confirm");
  const orderId = String(formData.get("orderId") ?? "");
  const paymentId = String(formData.get("paymentId") ?? "");
  const parsed = parseReceivedForm(formData);
  if (!parsed.ok) return { errors: parsed.errors };
  return attempt(async () => {
    const r = await confirmTransfer(paymentId, staff, parsed.data);
    if (r.result === "already") return { error: "This transfer was already checked. Reload the page." };
    await logAudit({ actorId: staff.id, action: "order.confirm_transfer", entity: "Order", entityId: orderId, after: { paymentId, ...parsed.data, receivedAt: parsed.data.receivedAt?.toISOString() ?? null } });
    return done(orderId, paidMessage(r));
  });
}

/** Money for this order is in the bank, but the customer never reported it here. */
export async function recordTransferAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("payments:confirm");
  const orderId = String(formData.get("orderId") ?? "");
  const parsed = parseReceivedForm(formData);
  if (!parsed.ok) return { errors: parsed.errors };
  return attempt(async () => {
    const r = await recordTransfer(orderId, staff, parsed.data);
    await logAudit({ actorId: staff.id, action: "order.record_transfer", entity: "Order", entityId: orderId, after: { ...parsed.data, receivedAt: parsed.data.receivedAt?.toISOString() ?? null } });
    return done(orderId, paidMessage(r));
  });
}

/** The reported transfer is not in the bank account. The customer is told why. */
export async function rejectTransferAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("payments:confirm");
  const orderId = String(formData.get("orderId") ?? "");
  const paymentId = String(formData.get("paymentId") ?? "");
  const parsed = parseRejectForm(formData);
  if (!parsed.ok) return { errors: parsed.errors };
  return attempt(async () => {
    await rejectTransfer(paymentId, staff, parsed.data.reason);
    await logAudit({ actorId: staff.id, action: "order.reject_transfer", entity: "Order", entityId: orderId, after: { paymentId, reason: parsed.data.reason } });
    return done(orderId, "Marked as not received. The customer was told by email.");
  });
}

/** Items "available on request" are confirmed (or dropped) and priced; the customer is sent the account details. */
export async function confirmOrderAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("orders:write");
  const orderId = String(formData.get("orderId") ?? "");
  const items = await db.orderItem.findMany({ where: { orderId }, select: { id: true, name: true, unitPriceNgn: true } });
  const parsed = parseConfirmOrderForm(formData, items.map((i) => i.id));
  if (!parsed.ok) return { errors: parsed.errors, error: parsed.errors.lines };
  return attempt(async () => {
    const changes = await confirmRequestOrder(orderId, staff, parsed.data);
    await logAudit({
      actorId: staff.id,
      action: "order.confirm",
      entity: "Order",
      entityId: orderId,
      before: { items: items.map((i) => ({ id: i.id, unitPriceNgn: i.unitPriceNgn })) },
      after: { lines: parsed.data.map((l) => ({ id: l.itemId, keep: l.keep, unitPriceNgn: l.unitPriceNgn })), changes },
    });
    return done(orderId, "Order confirmed. The customer was emailed the amount and the account details.");
  });
}

export async function addChargeAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("orders:write");
  const orderId = String(formData.get("orderId") ?? "");
  const parsed = parseChargeForm(formData);
  if (!parsed.ok) return { errors: parsed.errors };
  return attempt(async () => {
    await addCharge(orderId, staff, parsed.data);
    await logAudit({ actorId: staff.id, action: "order.add_charge", entity: "Order", entityId: orderId, after: { ...parsed.data } });
    return done(orderId, `${parsed.data.label} added. The customer was emailed the new amount.`);
  });
}

export async function removeChargeAction(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("orders:write");
  const orderId = String(formData.get("orderId") ?? "");
  const chargeId = String(formData.get("chargeId") ?? "");
  return attempt(async () => {
    const before = await db.orderCharge.findUnique({ where: { id: chargeId }, select: { label: true, amountNgn: true, kind: true } });
    await removeCharge(chargeId, staff);
    await logAudit({ actorId: staff.id, action: "order.remove_charge", entity: "Order", entityId: orderId, before: before ?? null });
    return done(orderId, "Charge removed.");
  });
}

export async function advanceOrder(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const staff = await requireStaff("orders:write");
  const orderId = String(formData.get("orderId") ?? "");
  const to = String(formData.get("to") ?? "") as OrderStatus;
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || undefined;
  const error = await changeOrderStatus(orderId, to, staff.id, note);
  if (error) return { error };
  await logAudit({ actorId: staff.id, action: "order.status", entity: "Order", entityId: orderId, after: { to, note: note ?? null } });
  return done(orderId, "Order updated. The customer was emailed.");
}

/** Ask Paystack again about this order's open payments (a customer who paid but never came back). */
export async function reverifyOrder(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  await requireStaff("orders:write");
  const orderId = String(formData.get("orderId") ?? "");
  try {
    await reconcileOrder(orderId);
  } catch (e) {
    console.error("reverify failed", e);
    return { error: "Could not reach Paystack. Try again in a moment." };
  }
  return done(orderId, "Checked with Paystack. If the customer paid, the order is now marked paid.");
}
