"use server";

import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/admin/audit";
import { requireStaff } from "@/lib/admin/guard";
import { parseSettingsForm } from "@/lib/admin/settings-form";
import { db } from "@/lib/db";
import { notifyBankChanged } from "@/lib/orders/notify";
import { BANK_KEY, ORDER_KEY, PAYMENT_KEY, bankFromEnv, getBank, getOrderSettings, getPaymentSettings } from "@/lib/settings";

export interface SettingsState {
  errors?: Record<string, string>;
  saved?: boolean;
  message?: string;
}

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  // Owners only: these settings decide where customers' money goes.
  const staff = await requireStaff("settings:write");
  // When the account is fixed on the server, the form cannot change it, whatever is posted.
  const bankLocked = bankFromEnv() !== null;
  const parsed = parseSettingsForm(formData, { bankLocked });
  if (!parsed.ok) return { errors: parsed.errors };

  const [oldBank, oldOrders, oldPayments] = await Promise.all([getBank(), getOrderSettings(), getPaymentSettings()]);
  const { bank, holdHours, reportedHoldHours, paystackEnabled } = parsed.data;
  const orders = { holdHours, reportedHoldHours };
  const payments = { paystackEnabled };

  await db.$transaction([
    ...(bank ? [db.setting.upsert({ where: { key: BANK_KEY }, create: { key: BANK_KEY, value: bank }, update: { value: bank } })] : []),
    db.setting.upsert({ where: { key: ORDER_KEY }, create: { key: ORDER_KEY, value: orders }, update: { value: orders } }),
    db.setting.upsert({ where: { key: PAYMENT_KEY }, create: { key: PAYMENT_KEY, value: payments }, update: { value: payments } }),
  ]);

  // Changing the account number is the most sensitive edit in the system: always logged, and every owner is emailed.
  if (bank && JSON.stringify(oldBank) !== JSON.stringify(bank)) {
    await logAudit({ actorId: staff.id, action: "settings.bank", entity: "Setting", entityId: BANK_KEY, before: { ...oldBank }, after: { ...bank } });
    notifyBankChanged(oldBank, bank, staff.name);
  }
  if (oldOrders.holdHours !== holdHours || oldOrders.reportedHoldHours !== reportedHoldHours) {
    await logAudit({ actorId: staff.id, action: "settings.orders", entity: "Setting", entityId: ORDER_KEY, before: { ...oldOrders }, after: orders });
  }
  if (oldPayments.paystackEnabled !== paystackEnabled) {
    await logAudit({ actorId: staff.id, action: "settings.payments", entity: "Setting", entityId: PAYMENT_KEY, before: { ...oldPayments }, after: payments });
  }

  revalidatePath("/admin/settings");
  revalidatePath("/checkout");
  return { saved: true };
}
