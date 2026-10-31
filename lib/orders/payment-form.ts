/**
 * Validation for the bank-transfer forms: the customer's "I have made the transfer" and the staff forms that record
 * what arrived, reject a transfer, add a charge, or confirm an order whose items were "available on request".
 * Pure, so every rule is tested without a browser. Server actions are publicly POSTable, so everything is re-checked.
 */

interface FormLike {
  get(name: string): FormDataEntryValue | null;
}

type Result<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

const text = (form: FormLike, n: string, max: number) => (typeof form.get(n) === "string" ? String(form.get(n)).trim().slice(0, max) : "");

/** The largest single amount any form accepts: well above any system the shop sells, well below integer trouble. */
export const MAX_NGN = 500_000_000;

/** Whole naira typed by a person: "1,250,000", "₦1 250 000" and "1250000.00" all mean 1250000. Null when unreadable. */
export function parseNaira(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, "").replace(/^NGN/i, "").replace(/\.0+$/, "");
  if (!/^\d{1,9}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n > 0 && n <= MAX_NGN ? n : null;
}

/** A date-time picked in the admin (datetime-local, read as Lagos time, UTC+1 all year). Null when empty or invalid. */
export function parseLagosDateTime(input: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const d = new Date(`${input}:00+01:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The value a datetime-local input needs for `d` in Lagos time. */
export function toLagosInput(d: Date): string {
  return new Date(d.getTime() + 3_600_000).toISOString().slice(0, 16);
}

// ─── Customer: "I have made the transfer" ────────────────────────────────────

/** Vercel refuses request bodies over 4.5 MB, so receipts stay under 4 MB (the form shrinks big photos first). */
export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"] as const;

export interface ReportInput {
  payerName: string;
  amountNgn: number;
}

export function parseReportForm(form: FormLike): Result<ReportInput> {
  const errors: Record<string, string> = {};
  const payerName = text(form, "payerName", 80);
  if (payerName.length < 3) errors.payerName = "Enter the name on the account you paid from";
  const amountNgn = parseNaira(text(form, "amount", 20));
  if (amountNgn === null) errors.amount = "Enter the amount you sent, e.g. 450000";
  if (Object.keys(errors).length || amountNgn === null) return { ok: false, errors };
  return { ok: true, data: { payerName, amountNgn } };
}

// ─── Staff: record what arrived in the bank account ──────────────────────────

export interface ReceivedInput {
  receivedNgn: number;
  payerName: string | null;
  /** Upper-cased with spaces removed, so the same reference typed twice is recognised. */
  bankReference: string | null;
  receivedAt: Date | null;
}

export function parseReceivedForm(form: FormLike): Result<ReceivedInput> {
  const errors: Record<string, string> = {};
  const receivedNgn = parseNaira(text(form, "receivedNgn", 20));
  if (receivedNgn === null) errors.receivedNgn = "Enter the amount that arrived, as the bank app shows it";
  const ref = text(form, "bankReference", 80).replace(/\s+/g, "").toUpperCase();
  if (ref && ref.length < 6) errors.bankReference = "A bank reference is at least 6 characters. Leave it empty if you do not have one";
  const when = text(form, "receivedAt", 20);
  const receivedAt = when ? parseLagosDateTime(when) : null;
  if (when && !receivedAt) errors.receivedAt = "Pick the date and time the money arrived";
  if (receivedAt && receivedAt.getTime() > Date.now() + 10 * 60_000) errors.receivedAt = "That time is in the future";
  // The box is the staff member's statement that they looked at the bank account, not at a receipt.
  if (form.get("funds") !== "on") errors.funds = "Tick the box to confirm the money is in the bank account";
  if (Object.keys(errors).length || receivedNgn === null) return { ok: false, errors };
  return { ok: true, data: { receivedNgn, payerName: text(form, "payerName", 80) || null, bankReference: ref || null, receivedAt } };
}

export function parseRejectForm(form: FormLike): Result<{ reason: string }> {
  const reason = text(form, "reason", 300);
  if (reason.length < 5) return { ok: false, errors: { reason: "Say what you found (or did not find), so the customer knows what to do" } };
  return { ok: true, data: { reason } };
}

// ─── Staff: charges added after checkout ─────────────────────────────────────

export const CHARGE_KINDS = ["DELIVERY", "INSTALLATION", "OTHER"] as const;
export type ChargeKindInput = (typeof CHARGE_KINDS)[number];
export const CHARGE_LABEL: Record<ChargeKindInput, string> = { DELIVERY: "Delivery", INSTALLATION: "Installation", OTHER: "Other charge" };

export function parseChargeForm(form: FormLike): Result<{ kind: ChargeKindInput; label: string; amountNgn: number }> {
  const errors: Record<string, string> = {};
  const k = form.get("kind");
  const kind = CHARGE_KINDS.find((x) => x === k);
  if (!kind) errors.kind = "Choose what the charge is for";
  const amountNgn = parseNaira(text(form, "amountNgn", 20));
  if (amountNgn === null) errors.amountNgn = "Enter the amount agreed with the customer";
  const typed = text(form, "label", 120);
  if (kind === "OTHER" && typed.length < 3) errors.label = "Say what the charge is for";
  if (Object.keys(errors).length || !kind || amountNgn === null) return { ok: false, errors };
  return { ok: true, data: { kind, label: typed || CHARGE_LABEL[kind], amountNgn } };
}

// ─── Staff: confirm an order with items "available on request" ───────────────

export interface ConfirmLine {
  itemId: string;
  keep: boolean;
  unitPriceNgn: number;
}

/** One row per order item: `keep_<id>` (checkbox) and `price_<id>`. Only the order's own item ids are read. */
export function parseConfirmOrderForm(form: FormLike, itemIds: string[]): Result<ConfirmLine[]> {
  const errors: Record<string, string> = {};
  const lines: ConfirmLine[] = [];
  for (const id of itemIds) {
    const keep = form.get(`keep_${id}`) === "on";
    const price = parseNaira(text(form, `price_${id}`, 20));
    if (keep && price === null) errors[`price_${id}`] = "Enter the unit price";
    lines.push({ itemId: id, keep, unitPriceNgn: price ?? 0 });
  }
  if (!lines.some((l) => l.keep)) errors.lines = "Keep at least one item. If you cannot supply any of them, cancel the order instead";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: lines };
}
