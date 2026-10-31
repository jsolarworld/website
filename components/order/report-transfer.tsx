"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { MAX_RECEIPT_BYTES } from "@/lib/orders/payment-form";

const SHRINK_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SHRINK_OVER = 2.5 * 1024 * 1024;

/** Big phone photos are shrunk in the browser (to about 2000px, JPEG) so they fit under the upload limit. */
async function shrink(file: File): Promise<File> {
  if (!SHRINK_TYPES.has(file.type) || file.size <= SHRINK_OVER) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

interface Props {
  orderNumber: string;
  token: string;
  /** What is still owed, filled in as the amount. */
  defaultAmount: number;
  /** The gold button: only when this form is the main action on the page. */
  primary?: boolean;
  /** Attach a receipt to a transfer already reported, instead of reporting a new one. */
  existing?: { paymentId: string; payerName: string; amountNgn: number };
  /** Start closed behind a button (e.g. "Made another transfer?"). */
  collapsedLabel?: string;
}

/**
 * "I have made the transfer". Posts to /api/order/report; without JavaScript the same form posts there directly and
 * the server sends the customer back to the order page. It never marks anything paid: staff check the bank.
 */
export function ReportTransfer({ orderNumber, token, defaultAmount, primary = false, existing, collapsedLabel }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(!collapsedLabel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const body = new FormData(e.currentTarget);
    const file = body.get("file");
    if (file instanceof File && file.size > 0) {
      const small = await shrink(file);
      if (small.size > MAX_RECEIPT_BYTES) {
        setError("That file is over 4 MB. Please send a screenshot of the receipt instead.");
        setBusy(false);
        return;
      }
      body.set("file", small);
    }
    try {
      const res = await fetch("/api/order/report", { method: "POST", body, headers: { Accept: "application/json" } });
      const json = (await res.json().catch(() => ({}))) as { error?: string; errors?: Record<string, string> };
      if (!res.ok) {
        if (json.errors) setErrors(json.errors);
        throw new Error(json.error ?? (json.errors ? "Please fix the highlighted fields." : "Something went wrong. Please try again."));
      }
      setDone(true);
      if (collapsedLabel) setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {done && <Notice tone="positive">Thank you. We have your message and will check our bank account.</Notice>}
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          {collapsedLabel}
        </Button>
      </div>
    );
  }

  return (
    <form action="/api/order/report" method="post" encType="multipart/form-data" onSubmit={submit} className="space-y-4">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <input type="hidden" name="token" value={token} />
      {error && <Notice tone="danger">{error}</Notice>}
      {done && !existing && <Notice tone="positive">Thank you. We are checking our bank account and will confirm here and by email.</Notice>}

      {existing ? (
        <>
          <input type="hidden" name="paymentId" value={existing.paymentId} />
          <input type="hidden" name="payerName" value={existing.payerName} />
          <input type="hidden" name="amount" value={String(existing.amountNgn)} />
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="payerName" id={`payerName-${orderNumber}`} label="Name on the account you paid from" error={errors.payerName} hint="It may be someone else's account">
            {(f) => <Input {...f} autoComplete="name" />}
          </Field>
          <Field name="amount" id={`amount-${orderNumber}`} label="Amount you sent (₦)" error={errors.amount}>
            {(f) => <Input {...f} inputMode="numeric" defaultValue={String(defaultAmount)} />}
          </Field>
        </div>
      )}

      <Field
        name="file"
        id={`file-${existing?.paymentId ?? orderNumber}`}
        label={existing ? "Your receipt" : "Receipt (optional)"}
        required={Boolean(existing)}
        hint="A screenshot, a photo or the PDF from your bank app"
      >
        {(f) => <input {...f} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" className="text-sm" />}
      </Field>

      <Button type="submit" variant={primary ? "primary" : "outline"} size={primary ? "lg" : "md"} disabled={busy}>
        {busy ? "Sending…" : existing ? "Send the receipt" : "I have made the transfer"}
      </Button>
    </form>
  );
}
