"use client";

import { keepValues } from "@/lib/keep-form";
import { useActionState, useState } from "react";
import { placeOrder, type CheckoutState } from "@/app/checkout/actions";
import { Button, Card, CardBody, Eyebrow, Field, Input, Notice, Textarea } from "@/components/ui";

/**
 * Collecting from the shop is the default, and bank transfer to the shop's own account is the main way to pay.
 * Card payment (Paystack) appears only when an owner has switched it on; the server checks that again.
 */
export function CheckoutForm({ paystack, needsConfirmation }: { paystack: boolean; needsConfirmation: boolean }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrder, {});
  const [fulfilment, setFulfilment] = useState("PICKUP");
  const e = state.errors ?? {};

  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-6">
      {state.error && <Notice tone="danger">{state.error}</Notice>}
      {Object.keys(e).length > 0 && <Notice tone="danger" title="Please fix the highlighted fields" />}

      {needsConfirmation && (
        <Notice tone="info" title="We confirm before you pay">
          Some items are available on request. Send your order and we check that we have them and the price, usually within a few hours. Then we send you the amount and our account
          number. Do not pay anything before that.
        </Notice>
      )}

      <Card>
        <CardBody className="grid gap-5 sm:grid-cols-2">
          <Eyebrow className="sm:col-span-2">Your details</Eyebrow>
          <Field name="fullName" label="Full name" error={e.fullName} className="sm:col-span-2">
            {(f) => <Input {...f} autoComplete="name" />}
          </Field>
          <Field name="phone" label="Phone (WhatsApp)" error={e.phone} hint="We call or message you about your order">
            {(f) => <Input {...f} type="tel" inputMode="tel" autoComplete="tel" />}
          </Field>
          <Field name="email" label="Email" error={e.email} hint="Your order link, our account details and your receipt">
            {(f) => <Input {...f} type="email" autoComplete="email" />}
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-5">
          <Eyebrow>Getting your order</Eyebrow>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["PICKUP", "Collect at our shop", "Alaba International Market. Free."],
              ["LAGOS_DELIVERY", "Delivery in Lagos", "We agree the delivery cost with you on WhatsApp."],
              ["INTERSTATE_DELIVERY", "Delivery to another state", "We agree the delivery cost with you on WhatsApp."],
            ].map(([value, title, sub]) => (
              <label key={value} className={`cursor-pointer rounded-lg border p-4 text-sm ${fulfilment === value ? "border-navy-600 bg-navy-50" : "border-line-strong bg-surface"}`}>
                <input type="radio" name="fulfilment" value={value} checked={fulfilment === value} onChange={() => setFulfilment(value)} className="sr-only" />
                <span className="block font-semibold text-strong">{title}</span>
                <span className="mt-1 block text-muted">{sub}</span>
              </label>
            ))}
          </div>

          {fulfilment !== "PICKUP" && (
            <div className="grid gap-5 sm:grid-cols-2">
              <p className="text-sm text-muted sm:col-span-2">The price online is for the goods only. Delivery is paid separately, once we have agreed the cost with you on WhatsApp.</p>
              <Field name="deliveryState" label="State" error={e.deliveryState}>
                {(f) => <Input {...f} defaultValue={fulfilment === "LAGOS_DELIVERY" ? "Lagos" : ""} />}
              </Field>
              <Field name="deliveryArea" label="Area or town" error={e.deliveryArea}>
                {(f) => <Input {...f} />}
              </Field>
              <Field name="deliveryAddress" label="Street address" error={e.deliveryAddress} className="sm:col-span-2">
                {(f) => <Input {...f} autoComplete="street-address" />}
              </Field>
              <Field name="landmark" label="Nearest landmark" required={false} className="sm:col-span-2">
                {(f) => <Input {...f} />}
              </Field>
            </div>
          )}
          <Field name="notes" label="Anything we should know?" required={false}>
            {(f) => <Textarea {...f} rows={2} />}
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-4">
          <Eyebrow>How will you pay?</Eyebrow>
          {e.method && <p className="text-sm text-alert-600">{e.method}</p>}
          <div className={`grid gap-3 ${paystack ? "sm:grid-cols-2" : ""}`}>
            <label className="cursor-pointer rounded-lg border border-line-strong bg-surface p-4 text-sm has-[:checked]:border-navy-600 has-[:checked]:bg-navy-50">
              <input type="radio" name="method" value="BANK_TRANSFER" defaultChecked className="sr-only" />
              <span className="block font-semibold text-strong">Bank transfer to our account</span>
              <span className="mt-1 block text-muted">
                {needsConfirmation
                  ? "Once we confirm your order, we send you the amount and our account number."
                  : "After you place the order we show you our account number. Transfer from any bank app, then tell us on the order page and we confirm it."}
              </span>
            </label>
            {paystack && (
              <label className="cursor-pointer rounded-lg border border-line-strong bg-surface p-4 text-sm has-[:checked]:border-navy-600 has-[:checked]:bg-navy-50">
                <input type="radio" name="method" value="PAYSTACK" className="sr-only" />
                <span className="block font-semibold text-strong">Pay with card</span>
                <span className="mt-1 block text-muted">Card or USSD through Paystack.</span>
              </label>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Honeypot: hidden from people, filled by bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="terms" className="mt-0.5 size-5" />
          <span>
            I agree to the <a href="/terms" className="underline">terms of sale</a>, the <a href="/returns-and-warranty" className="underline">returns and warranty policy</a> and the{" "}
            <a href="/privacy" className="underline">privacy policy</a>. Returns are only accepted for unopened, unused items on the day of purchase.
          </span>
        </label>
        {e.terms && <p className="mt-1 text-sm text-alert-600">{e.terms}</p>}
      </div>

      <Button type="submit" variant="primary" size="lg" disabled={pending}>
        {pending ? "Sending…" : needsConfirmation ? "Send my order" : "Place order"}
      </Button>
    </form>
  );
}
