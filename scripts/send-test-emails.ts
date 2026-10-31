import "dotenv/config";
import "./live-site-url";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { passwordResetMail } from "../lib/admin/emails";
import type { Mail } from "../lib/email-layout";
import { SALES_FROM, sendEmail } from "../lib/email";
import * as mail from "../lib/orders/emails";
import { SITE } from "../lib/site";

/**
 * One of every email the site sends, with made-up order data, to see how they look in a real inbox.
 *
 *   pnpm email:test you@example.com        send them all (needs RESEND_API_KEY and EMAIL_FROM in .env)
 *   pnpm email:test --out <folder>         write them as .html files instead, to open in a browser
 *
 * Subjects start with "[Test]". The order links point to an order that does not exist. Order emails go out from
 * the sales sender, the rest from EMAIL_FROM, exactly as the site sends them.
 */

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const outDir = outAt >= 0 ? args[outAt + 1] : null;
const to = args.find((a, i) => a.includes("@") && !(outAt >= 0 && i === outAt + 1));
if (!outDir && !to) {
  console.error("Usage: pnpm email:test you@example.com   |   pnpm email:test --out <folder>");
  process.exit(1);
}

const shop: mail.MailShop = { name: SITE.name, address: SITE.address, hours: SITE.hours, phones: SITE.phones };
const bank: mail.MailBank = { bankName: "FCMB", accountNumber: "1049984602", accountName: "J SOLAR WORLD ENERGY" };
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
const admin = `${SITE.url}/admin/orders`;

const base: mail.MailOrder = {
  orderNumber: "JSW-TEST123",
  fullName: "Ada Obi",
  phone: "08031234567",
  email: "ada@example.com",
  link: `${SITE.url}/order/JSW-TEST123?t=test`,
  status: "PENDING_PAYMENT",
  fulfilment: "PICKUP",
  deliveryPlace: null,
  paymentMethod: "BANK_TRANSFER",
  items: [
    { name: "Felicity 5kVA 48V inverter", quantity: 1, unitPriceNgn: 850_000 },
    { name: "Felicity 5kWh lithium battery", quantity: 1, unitPriceNgn: 1_250_000 },
    { name: "450W mono solar panel", quantity: 4, unitPriceNgn: 95_000 },
  ],
  charges: [],
  totalNgn: 2_480_000,
  paidNgn: 0,
  balanceNgn: 2_480_000,
  expiresAt: inHours(12),
};
const paid = { ...base, status: "PAID" as const, paidNgn: base.totalNgn, balanceNgn: 0, expiresAt: null };
const delivery = { ...paid, fulfilment: "INTERSTATE_DELIVERY" as const, deliveryPlace: "12 Ring Road, Ibadan, Oyo" };
const withCharge = {
  ...delivery,
  charges: [{ label: "Delivery to Ibadan", amountNgn: 35_000 }],
  totalNgn: base.totalNgn + 35_000,
  balanceNgn: 35_000,
};

const sales = (m: Mail | null) => (m ? { m, from: SALES_FROM } : null);
const usual = (m: Mail) => ({ m, from: undefined });

const emails = [
  sales(mail.orderPlaced(base, bank, shop)),
  sales(mail.orderPlaced({ ...base, status: "AWAITING_CONFIRMATION", expiresAt: null }, bank, shop)),
  sales(mail.orderPlaced({ ...base, paymentMethod: "PAYSTACK" }, bank, shop)),
  sales(mail.orderConfirmed(base, bank, shop, ["Felicity 5kWh lithium battery: ₦1,250,000 each (was ₦1,200,000)"])),
  sales(mail.paymentReceived({ ...base, paidNgn: 1_500_000, balanceNgn: 980_000 }, shop, 1_500_000)),
  sales(mail.paymentReceived(paid, shop, 980_000)),
  sales(mail.transferNotFound(base, shop, "No transfer from “ADA OBI” reached our account today.")),
  sales(mail.chargeAdded(withCharge, bank, shop, { label: "Delivery to Ibadan", amountNgn: 35_000 })),
  sales(mail.statusChanged({ ...paid, status: "PROCESSING" }, shop, "PROCESSING")),
  sales(mail.statusChanged({ ...paid, status: "READY_FOR_PICKUP" }, shop, "READY_FOR_PICKUP")),
  sales(mail.statusChanged({ ...delivery, status: "OUT_FOR_DELIVERY" }, shop, "OUT_FOR_DELIVERY", "Driver: Musa, 0803 000 0000. Expected tomorrow afternoon.")),
  sales(mail.statusChanged({ ...paid, status: "COMPLETED" }, shop, "COMPLETED")),
  sales(mail.statusChanged({ ...base, status: "CANCELLED" }, shop, "CANCELLED", "We could not supply the battery in time.")),
  sales(mail.statusChanged({ ...paid, status: "REFUNDED" }, shop, "REFUNDED")),
  sales(mail.orderExpired({ ...base, status: "CANCELLED" }, shop)),
  sales(mail.staffNewOrder(base, admin)),
  sales(mail.staffNewOrder({ ...base, status: "AWAITING_CONFIRMATION", expiresAt: null }, admin)),
  sales(mail.staffTransferReported(base, admin, { payerName: "ADA OBI", amountNgn: 2_480_000, hasReceipt: true })),
  usual(mail.ownersBankChanged(bank, { bankName: "TEST BANK", accountNumber: "0000000000", accountName: "TEST ONLY" }, "Test (no change was made)", new Date())),
  usual(passwordResetMail("Ada", `${SITE.url}/admin/reset-password?token=test`)),
].filter((e) => e !== null);

async function main() {
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    emails.forEach(({ m }, i) => {
      const name = `${String(i + 1).padStart(2, "0")}.html`;
      writeFileSync(join(outDir, name), m.html);
      console.log(`${name}  ${m.subject}`);
    });
    return;
  }
  if (!process.env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set: nothing would be sent.");
  let sent = 0;
  for (const { m, from } of emails) {
    const r = await sendEmail({ to: to!, subject: `[Test] ${m.subject}`, text: m.text, html: m.html, from });
    console.log(`${r.sent ? "sent  " : "FAILED"}  ${m.subject}`);
    if (r.sent) sent++;
    await new Promise((resolve) => setTimeout(resolve, 700)); // stay under Resend's rate limit
  }
  console.log(`\n${sent} of ${emails.length} sent to ${to}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
