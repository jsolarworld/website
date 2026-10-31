import "server-only";
import { db } from "./db";

/** Admin-editable business settings, stored as rows in the Setting table. Defaults apply until a row exists. */

export interface BankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface OrderSettings {
  /** Hours an unpaid order holds its stock before it expires. */
  holdHours: number;
  /** Once the customer says they transferred, the hold becomes at least this long, so staff can check the bank. */
  reportedHoldHours: number;
}

export interface PaymentSettings {
  /** Offer card payment through Paystack next to bank transfer. Off unless an owner switches it on. */
  paystackEnabled: boolean;
}

export const BANK_KEY = "business.bank";
export const ORDER_KEY = "orders.settings";
export const PAYMENT_KEY = "payments.settings";

// From the owner, verified in the WhatsApp chat.
export const DEFAULT_BANK: BankDetails = {
  bankName: "FCMB",
  accountNumber: "1049984602",
  accountName: "J SOLAR WORLD ENERGY",
};
export const DEFAULT_ORDER_SETTINGS: OrderSettings = { holdHours: 12, reportedHoldHours: 72 };
export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = { paystackEnabled: false };

/**
 * The bank account fixed on the server (BANK_NAME, BANK_ACCOUNT_NUMBER, BANK_ACCOUNT_NAME), or null.
 * When all three are set, nobody can change the account from the admin: someone who got into an owner's account
 * still could not send customers' money elsewhere. Partly set counts as not set, and says so in the log.
 */
export function bankFromEnv(): BankDetails | null {
  const bankName = process.env.BANK_NAME?.trim();
  const accountNumber = process.env.BANK_ACCOUNT_NUMBER?.replace(/[\s-]/g, "");
  const accountName = process.env.BANK_ACCOUNT_NAME?.trim().toUpperCase();
  if (!bankName && !accountNumber && !accountName) return null;
  if (!bankName || !accountName || !accountNumber || !/^\d{10}$/.test(accountNumber)) {
    console.error("BANK_NAME, BANK_ACCOUNT_NUMBER (10 digits) and BANK_ACCOUNT_NAME must all be set to fix the bank account; using the admin setting");
    return null;
  }
  return { bankName, accountNumber, accountName };
}

export async function getBank(): Promise<BankDetails> {
  const fixed = bankFromEnv();
  if (fixed) return fixed;
  const row = await db.setting.findUnique({ where: { key: BANK_KEY } });
  return { ...DEFAULT_BANK, ...((row?.value ?? {}) as Partial<BankDetails>) };
}

export async function getOrderSettings(): Promise<OrderSettings> {
  const row = await db.setting.findUnique({ where: { key: ORDER_KEY } });
  return { ...DEFAULT_ORDER_SETTINGS, ...((row?.value ?? {}) as Partial<OrderSettings>) };
}

export async function getPaymentSettings(): Promise<PaymentSettings> {
  const row = await db.setting.findUnique({ where: { key: PAYMENT_KEY } });
  return { ...DEFAULT_PAYMENT_SETTINGS, ...((row?.value ?? {}) as Partial<PaymentSettings>) };
}

export const paystackConfigured = () => Boolean(process.env.PAYSTACK_SECRET_KEY);

/** Card payment is offered only when an owner switched it on AND the Paystack key is set. Checked on the server. */
export async function paystackAvailable(): Promise<boolean> {
  return paystackConfigured() && (await getPaymentSettings()).paystackEnabled;
}
