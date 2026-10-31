"use client";

import { useActionState } from "react";
import {
  addChargeAction,
  advanceOrder,
  confirmOrderAction,
  confirmTransferAction,
  recordTransferAction,
  rejectTransferAction,
  removeChargeAction,
  reverifyOrder,
  type OrderActionState,
} from "@/app/admin/orders/actions";
import { Button, Field, Input, Notice, Select, statusAccent } from "@/components/ui";
import { keepValues } from "@/lib/keep-form";
import { STATUS_LABEL, type OrderStatus } from "@/lib/orders/rules";
import { formatNaira } from "@/lib/site";

function Result({ state }: { state: OrderActionState }) {
  if (state.error) return <Notice tone="danger">{state.error}</Notice>;
  if (state.errors && Object.keys(state.errors).length) return <Notice tone="danger">Please fix the highlighted fields.</Notice>;
  if (state.message) return <Notice tone="positive">{state.message}</Notice>;
  return null;
}

// ─── Confirm an order with items "available on request" ─────────────────────

export function ConfirmOrderForm({ orderId, items }: { orderId: string; items: { id: string; name: string; quantity: number; unitPriceNgn: number; onRequest: boolean }[] }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(confirmOrderAction, {});
  const e = state.errors ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className={`space-y-4 rounded-lg border border-navy-200 bg-navy-50 p-4 ${statusAccent("brand")}`}>
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <p className="font-medium text-strong">Confirm what you can supply, and today&apos;s prices</p>
        <p className="mt-1 text-sm text-muted">
          Untick anything you cannot supply. Change a price only if it changed. Items on the shelf are reserved when you confirm. The customer is then emailed the amount and the
          account details, and the payment hold starts.
        </p>
      </div>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {items.map((i) => (
          <li key={i.id} className="grid gap-3 p-3 sm:grid-cols-[auto_1fr_10rem] sm:items-center">
            <input type="checkbox" name={`keep_${i.id}`} defaultChecked aria-label={`Keep ${i.name}`} className="size-5" />
            <span className="text-sm">
              {i.name} <span className="text-muted">× {i.quantity}</span>
              {i.onRequest && <span className="block text-xs text-muted">Was available on request</span>}
            </span>
            <Field name={`price_${i.id}`} label="Unit price (₦)" error={e[`price_${i.id}`]}>
              {(f) => <Input {...f} inputMode="numeric" defaultValue={String(i.unitPriceNgn)} />}
            </Field>
          </li>
        ))}
      </ul>
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Confirming…" : "Confirm and send the account details"}
      </Button>
      <Result state={state} />
    </form>
  );
}

// ─── Transfers: confirm, reject, record ──────────────────────────────────────

/** `now` is the page's render time in Lagos (from the server, so server and browser agree), for "when it arrived". */
function ReceivedFields({ e, amount, payerName, idPrefix, now }: { e: Record<string, string>; amount: number; payerName: string; idPrefix: string; now: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field name="receivedNgn" id={`${idPrefix}-received`} label="Amount that arrived (₦)" error={e.receivedNgn} hint="Exactly as the bank app shows it">
        {(f) => <Input {...f} inputMode="numeric" defaultValue={String(amount)} />}
      </Field>
      <Field name="payerName" id={`${idPrefix}-payer`} label="Sender's name in the bank app" required={false}>
        {(f) => <Input {...f} defaultValue={payerName} />}
      </Field>
      <Field name="bankReference" id={`${idPrefix}-ref`} label="Bank reference or session ID" required={false} error={e.bankReference} hint="Stops one transfer being used for two orders">
        {(f) => <Input {...f} autoComplete="off" />}
      </Field>
      <Field name="receivedAt" id={`${idPrefix}-at`} label="When it arrived" required={false} error={e.receivedAt}>
        {(f) => <Input {...f} type="datetime-local" defaultValue={now} />}
      </Field>
    </div>
  );
}

function FundsTick({ error }: { error?: string }) {
  return (
    <div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="funds" className="mt-0.5 size-5" />
        <span>I checked our bank account and this money has arrived. (A receipt can be faked; the bank app cannot.)</span>
      </label>
      {error && <p className="mt-1 text-sm text-alert-600">{error}</p>}
    </div>
  );
}

export interface ReportedTransfer {
  id: string;
  amountNgn: number;
  payerName: string;
  reportedAt: string;
  proofPreview: string | null;
  proofUrl: string | null;
}

/** One transfer the customer reported: confirm what arrived, or say it is not there. */
export function TransferCheck({ orderId, transfer, now }: { orderId: string; transfer: ReportedTransfer; now: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(confirmTransferAction, {});
  const [rejectState, rejectAction, rejecting] = useActionState<OrderActionState, FormData>(rejectTransferAction, {});
  const e = state.errors ?? {};
  return (
    <div className={`space-y-4 rounded-lg border border-ember-300 bg-ember-50 p-4 ${statusAccent("warning")}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-medium text-strong">
            Customer says: {formatNaira(transfer.amountNgn)} from &ldquo;{transfer.payerName}&rdquo;
          </p>
          <p className="text-sm text-muted">Told us {transfer.reportedAt}</p>
        </div>
        {transfer.proofPreview && (
          <a href={transfer.proofUrl ?? transfer.proofPreview} target="_blank" rel="noopener noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- a Cloudinary receipt, shown as uploaded */}
            <img src={transfer.proofPreview} alt="Transfer receipt uploaded by the customer" className="h-28 w-auto rounded border border-line bg-surface object-contain" />
            <span className="text-xs text-navy-600 underline">Open the receipt</span>
          </a>
        )}
      </div>

      <form action={action} onSubmit={keepValues(action)} className="space-y-4">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="paymentId" value={transfer.id} />
        <ReceivedFields e={e} amount={transfer.amountNgn} payerName={transfer.payerName} idPrefix={transfer.id} now={now} />
        <FundsTick error={e.funds} />
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Confirm money received"}
        </Button>
        <Result state={state} />
      </form>

      <details className="rounded-md border border-line bg-surface p-3">
        <summary className="cursor-pointer text-sm font-medium text-strong">Not in the bank account?</summary>
        <form action={rejectAction} onSubmit={keepValues(rejectAction)} className="mt-3 space-y-3">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="paymentId" value={transfer.id} />
          <Field name="reason" id={`${transfer.id}-reason`} label="What you found (the customer sees this)" error={rejectState.errors?.reason}>
            {(f) => <Input {...f} maxLength={300} placeholder="e.g. No transfer from this name today. The receipt does not match our account." />}
          </Field>
          <Button type="submit" variant="danger" size="sm" disabled={rejecting}>
            {rejecting ? "Saving…" : "Mark as not received"}
          </Button>
          <Result state={rejectState} />
        </form>
      </details>
    </div>
  );
}

/** Money for this order is in the bank, but the customer never told us (or paid in two parts). */
export function RecordTransferForm({ orderId, balanceNgn, payerName, now }: { orderId: string; balanceNgn: number; payerName: string; now: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(recordTransferAction, {});
  const e = state.errors ?? {};
  return (
    <details className="rounded-lg border border-line bg-surface p-4">
      <summary className="cursor-pointer font-medium text-strong">Record a transfer that is already in the bank</summary>
      <form action={action} onSubmit={keepValues(action)} className="mt-4 space-y-4">
        <input type="hidden" name="orderId" value={orderId} />
        <ReceivedFields e={e} amount={balanceNgn} payerName={payerName} idPrefix="record" now={now} />
        <FundsTick error={e.funds} />
        <Button type="submit" variant="chassis" disabled={pending}>
          {pending ? "Saving…" : "Record money received"}
        </Button>
        <Result state={state} />
      </form>
    </details>
  );
}

// ─── Charges ─────────────────────────────────────────────────────────────────

export function ChargeForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(addChargeAction, {});
  const e = state.errors ?? {};
  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_9rem_auto] sm:items-end">
        <Field name="kind" label="Charge for" error={e.kind}>
          {(f) => (
            <Select {...f} defaultValue="DELIVERY">
              <option value="DELIVERY">Delivery</option>
              <option value="INSTALLATION">Installation</option>
              <option value="OTHER">Other</option>
            </Select>
          )}
        </Field>
        <Field name="label" label="Description" required={false} error={e.label}>
          {(f) => <Input {...f} maxLength={120} placeholder="e.g. Delivery to Ibadan" />}
        </Field>
        <Field name="amountNgn" label="Amount (₦)" error={e.amountNgn}>
          {(f) => <Input {...f} inputMode="numeric" />}
        </Field>
        <Button type="submit" variant="outline" disabled={pending}>
          Add
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function RemoveChargeButton({ orderId, chargeId }: { orderId: string; chargeId: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(removeChargeAction, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="chargeId" value={chargeId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>
        Remove
      </Button>
      {state.error && <span className="ml-2 text-xs text-alert-600">{state.error}</span>}
    </form>
  );
}

// ─── Status and Paystack ─────────────────────────────────────────────────────

export function StatusForm({ orderId, next }: { orderId: string; next: OrderStatus[] }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(advanceOrder, {});
  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
        <Field name="to" label="Move order to" required={false}>
          {(f) => (
            <Select {...f}>
              {next.map((s) => (
                <option key={s} value={s}>
                  {s === "CANCELLED" ? "Cancelled (cannot supply / not paid)" : STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field name="note" label="Note for the customer (optional)" required={false}>
          {(f) => <Input {...f} maxLength={300} placeholder="e.g. Driver: Musa, 0803…" />}
        </Field>
        <Button type="submit" variant="chassis" disabled={pending}>
          Update
        </Button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function ReverifyForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<OrderActionState, FormData>(reverifyOrder, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Checking…" : "Re-check Paystack payment"}
      </Button>
      <Result state={state} />
    </form>
  );
}
