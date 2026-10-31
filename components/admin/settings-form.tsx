"use client";

import { keepValues } from "@/lib/keep-form";
import { useActionState } from "react";
import { saveSettings, type SettingsState } from "@/app/admin/settings/actions";
import { Button, Card, CardBody, Field, Input, Notice } from "@/components/ui";
import type { BankDetails, OrderSettings, PaymentSettings } from "@/lib/settings";

export function SettingsForm({
  bank,
  bankLocked,
  orders,
  payments,
  paystackKey,
}: {
  bank: BankDetails;
  bankLocked: boolean;
  orders: OrderSettings;
  payments: PaymentSettings;
  paystackKey: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettings, {});
  const e = state.errors ?? {};

  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-6">
      {state.saved && <Notice tone="positive">Settings saved.</Notice>}
      {Object.keys(e).length > 0 && <Notice tone="danger" title="Please fix the highlighted fields" />}

      <Card>
        <CardBody className="space-y-5">
          <div>
            <h2 className="text-title">Bank account for transfers</h2>
            <p className="mt-1 text-sm text-muted">The main way customers pay. They are shown these details on their order page and in their emails.</p>
          </div>
          {bankLocked ? (
            <>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">Bank</dt>
                  <dd className="font-semibold text-strong">{bank.bankName}</dd>
                </div>
                <div>
                  <dt className="text-muted">Account number</dt>
                  <dd className="numeric font-semibold text-strong">{bank.accountNumber}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-muted">Account name</dt>
                  <dd className="font-semibold text-strong">{bank.accountName}</dd>
                </div>
              </dl>
              <Notice tone="info">This account is fixed on the server (the BANK_ settings on Vercel), so it cannot be changed here. That protects it if a staff password is stolen.</Notice>
            </>
          ) : (
            <>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field name="bankName" label="Bank" error={e.bankName}>
                  {(f) => <Input {...f} defaultValue={bank.bankName} />}
                </Field>
                <Field name="accountNumber" label="Account number" error={e.accountNumber} hint="10 digits">
                  {(f) => <Input {...f} inputMode="numeric" defaultValue={bank.accountNumber} />}
                </Field>
                <Field name="accountName" label="Account name" error={e.accountName} className="sm:col-span-2" hint="Exactly as the bank shows it">
                  {(f) => <Input {...f} defaultValue={bank.accountName} />}
                </Field>
              </div>
              <Notice tone="warning">Check every digit: money is sent exactly where this says. Every change is recorded with your name, and every owner is emailed.</Notice>
            </>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-4">
          <div>
            <h2 className="text-title">Card payment</h2>
            <p className="mt-1 text-sm text-muted">
              Bank transfer is always offered. Card payment through Paystack is extra: the money reaches the bank account a day or more later, and Paystack keeps a fee.
            </p>
          </div>
          <label className={`flex items-start gap-3 text-sm ${paystackKey ? "" : "opacity-60"}`}>
            <input type="checkbox" name="paystackEnabled" defaultChecked={payments.paystackEnabled} disabled={!paystackKey} className="mt-0.5 size-5" />
            <span>Also offer card payment through Paystack at checkout</span>
          </label>
          {!paystackKey && <p className="text-sm text-muted">Paystack is not set up on this server (no PAYSTACK_SECRET_KEY), so card payment stays off.</p>}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-5">
          <div>
            <h2 className="text-title">Unpaid orders</h2>
            <p className="mt-1 text-sm text-muted">
              An unpaid order keeps its items reserved for a while, then it is cancelled and the items go back on sale. Once a customer says they transferred, the hold is stretched so you
              have time to check the bank. An order with any money in never expires on its own.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field name="holdHours" label="Hold unpaid orders for (hours)" error={e.holdHours} hint="12 = half a day, 24 = one day">
              {(f) => <Input {...f} inputMode="numeric" defaultValue={String(orders.holdHours)} className="max-w-40" />}
            </Field>
            <Field name="reportedHoldHours" label="After &ldquo;I have paid&rdquo; (hours)" error={e.reportedHoldHours} hint="72 = three days, to cover Sunday">
              {(f) => <Input {...f} inputMode="numeric" defaultValue={String(orders.reportedHoldHours)} className="max-w-40" />}
            </Field>
          </div>
        </CardBody>
      </Card>

      <Button type="submit" variant="primary" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}
