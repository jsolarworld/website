import { NextResponse } from "next/server";
import { PROOF_FOLDER, RECEIPT_FORMATS, uploadImageFromServer } from "@/lib/cloudinary";
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES, parseReportForm } from "@/lib/orders/payment-form";
import { normalizeOrderNumber } from "@/lib/orders/rules";
import { OrderError, reportTransfer, tokenOk } from "@/lib/orders/service";

const TYPES = new Set<string>(RECEIPT_TYPES);

/**
 * "I have made the transfer": the payer's name, the amount and an optional receipt (photo or PDF), for an order whose
 * link token is valid. It never marks anything paid: staff confirm the money in the bank app. Answers JSON to the
 * page's script, and redirects back to the order page when the form was posted without JavaScript.
 */
export async function POST(req: Request) {
  const json = (req.headers.get("accept") ?? "").includes("application/json");
  const form = await req.formData().catch(() => null);
  const orderNumber = normalizeOrderNumber(String(form?.get("orderNumber") ?? ""));
  const token = String(form?.get("token") ?? "");
  if (!form || !orderNumber || !tokenOk(orderNumber, token)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  // Without JavaScript the page shows a fixed message for a code, never text taken from the address bar.
  const back = (code: string) => NextResponse.redirect(new URL(`/order/${orderNumber}?t=${encodeURIComponent(token)}&report=${code}#pay`, req.url), 303);
  const fail = (message: string, code: string, status = 400) => (json ? NextResponse.json({ error: message }, { status }) : back(code));

  const parsed = parseReportForm(form);
  if (!parsed.ok) return json ? NextResponse.json({ errors: parsed.errors }, { status: 400 }) : back("invalid");

  const file = form.get("file");
  let proofUrl: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (!TYPES.has(file.type)) return fail("Please upload a photo, a screenshot or a PDF of the receipt.", "file");
    if (file.size > MAX_RECEIPT_BYTES) return fail("That file is over 4 MB. Please send a screenshot instead.", "file");
    try {
      proofUrl = await uploadImageFromServer(file, `receipt-${orderNumber}`, PROOF_FOLDER, RECEIPT_FORMATS);
    } catch (e) {
      console.error("receipt upload failed", e);
      return fail("The receipt upload failed. Try again, or send it to us on WhatsApp.", "upload", 502);
    }
  }

  const paymentId = typeof form.get("paymentId") === "string" && form.get("paymentId") ? String(form.get("paymentId")) : null;
  try {
    await reportTransfer(orderNumber, { ...parsed.data, proofUrl, paymentId });
  } catch (e) {
    if (e instanceof OrderError) return fail(e.message, "closed");
    console.error("report transfer failed", e);
    return fail("Something went wrong. Please try again, or message us on WhatsApp.", "failed", 500);
  }
  return json ? NextResponse.json({ ok: true }) : back("ok");
}
