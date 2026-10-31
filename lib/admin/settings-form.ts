/** Validation for the admin settings form. Pure, so it is tested without a browser. */

export interface SettingsInput {
  /** Null when the bank account is fixed on the server (BANK_* settings) and the form does not carry it. */
  bank: { bankName: string; accountNumber: string; accountName: string } | null;
  holdHours: number;
  reportedHoldHours: number;
  paystackEnabled: boolean;
}

export type SettingsResult = { ok: true; data: SettingsInput } | { ok: false; errors: Record<string, string> };

interface FormLike {
  get(name: string): FormDataEntryValue | null;
}

export function parseSettingsForm(form: FormLike, opts: { bankLocked?: boolean } = {}): SettingsResult {
  const errors: Record<string, string> = {};
  const text = (n: string, max: number) => (typeof form.get(n) === "string" ? String(form.get(n)).trim().slice(0, max) : "");

  let bank: SettingsInput["bank"] = null;
  if (!opts.bankLocked) {
    const bankName = text("bankName", 60);
    if (bankName.length < 2) errors.bankName = "Enter the bank name";

    // Nigerian bank accounts (NUBAN) are exactly 10 digits. Spaces and dashes typed by a person are ignored.
    const accountNumber = text("accountNumber", 20).replace(/[\s-]/g, "");
    if (!/^\d{10}$/.test(accountNumber)) errors.accountNumber = "An account number is exactly 10 digits";

    const accountName = text("accountName", 80).toUpperCase();
    if (accountName.length < 3) errors.accountName = "Enter the account name exactly as the bank shows it";
    bank = { bankName, accountNumber, accountName };
  }

  const hold = Number(text("holdHours", 5));
  if (!Number.isInteger(hold) || hold < 1 || hold > 168) errors.holdHours = "Choose from 1 to 168 hours (a week)";

  const reported = Number(text("reportedHoldHours", 5));
  if (!Number.isInteger(reported) || reported < 1 || reported > 336) errors.reportedHoldHours = "Choose from 1 to 336 hours (two weeks)";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { bank, holdHours: hold, reportedHoldHours: reported, paystackEnabled: form.get("paystackEnabled") === "on" } };
}
