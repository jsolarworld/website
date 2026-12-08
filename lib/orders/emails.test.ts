import { describe, expect, it } from "vitest";
import { chargeAdded, orderConfirmed, orderPlaced, ownersBankChanged, paymentReceived, staffTransferReported, statusChanged, type MailOrder } from "./emails";

const bank = { bankName: "FCMB", accountNumber: "1049984602", accountName: "J SOLAR WORLD ENERGY" };
const shop = { name: "J Solar World Energy", address: "F-Line 1424, Ojo Alaba International Market", hours: "Mon–Sat, 24 hours.", phones: ["09044871185", "08100362453"] };
const order: MailOrder = {
  orderNumber: "JSW-ABC2345",
  fullName: "Ada Obi",
  link: "https://www.jsolarworld.com/order/JSW-ABC2345?t=token",
  status: "PENDING_PAYMENT",
  fulfilment: "PICKUP",
  deliveryPlace: null,
  paymentMethod: "BANK_TRANSFER",
  items: [{ name: "Felicity 5kVA inverter", quantity: 1, unitPriceNgn: 850_000 }],
  charges: [],
  totalNgn: 850_000,
  paidNgn: 0,
  balanceNgn: 850_000,
  expiresAt: new Date("2026-11-01T00:00:00Z"),
};
const naira = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);

describe("order emails", () => {
  it("tells a transfer customer exactly where to pay, what to write, and how to spot a fake account", () => {
    const m = orderPlaced(order, bank, shop);
    expect(m.subject).toContain("JSW-ABC2345");
    for (const s of ["1049984602", "J SOLAR WORLD ENERGY", "FCMB", "Narration (remark): JSW-ABC2345", naira(850_000), "different account", "09044871185", order.link]) {
      expect(m.text).toContain(s);
    }
  });

  it("never sends account details for an order still being confirmed", () => {
    const m = orderPlaced({ ...order, status: "AWAITING_CONFIRMATION", expiresAt: null }, bank, shop);
    expect(m.text).not.toContain("1049984602");
    expect(m.text).toMatch(/do not pay yet/i);
  });

  it("sends the account once the order is confirmed, with what changed", () => {
    const m = orderConfirmed(order, bank, shop, ["Felicity 5kVA inverter: ₦850,000 each (was ₦800,000)"]);
    expect(m.text).toContain("1049984602");
    expect(m.text).toContain("was ₦800,000");
  });

  it("asks only for what is still owed after a part payment", () => {
    const m = paymentReceived({ ...order, paidNgn: 500_000, balanceNgn: 350_000 }, shop, 500_000);
    expect(m.text).toContain(`${naira(350_000)} is still to pay`);
    const full = paymentReceived({ ...order, status: "PAID", paidNgn: 850_000, balanceNgn: 0 }, shop, 350_000);
    expect(full.subject).toBe("Payment received for order JSW-ABC2345");
    expect(full.text).toContain("fully paid");
  });

  it("asks for the delivery charge to the same account", () => {
    const o = { ...order, status: "PAID" as const, charges: [{ label: "Delivery to Ibadan", amountNgn: 35_000 }], totalNgn: 885_000, paidNgn: 850_000, balanceNgn: 35_000 };
    const m = chargeAdded(o, bank, shop, { label: "Delivery to Ibadan", amountNgn: 35_000 });
    expect(m.text).toContain(`Amount to pay: ${naira(35_000)}`);
    expect(m.text).toContain("1049984602");
  });

  it("sends status news only for the statuses customers care about", () => {
    expect(statusChanged(order, shop, "READY_FOR_PICKUP")?.text).toContain("Collect it");
    expect(statusChanged(order, shop, "PAID")).toBeNull();
  });

  it("asks for a Google review when the order is complete, and only then", () => {
    const review = "https://g.page/r/CZTOTIclKeHVEAI/review";
    const done = statusChanged({ ...order, status: "COMPLETED" }, shop, "COMPLETED")!;
    expect(done.html).toContain(review);
    expect(done.text).toContain(review);
    expect(done.text).toContain(order.link);
    expect(statusChanged(order, shop, "READY_FOR_PICKUP")?.html).not.toContain(review);
  });

  it("tells staff to check the bank, not the receipt", () => {
    const m = staffTransferReported(order, "https://admin", { payerName: "Chinedu Okafor", amountNgn: 850_000, hasReceipt: true });
    expect(m.subject).toContain("Chinedu Okafor");
    expect(m.text).toMatch(/not the receipt/);
  });

  it("escapes what customers type before it goes into the designed version", () => {
    const m = staffTransferReported({ ...order, fullName: "<img src=x onerror=alert(1)>" }, "https://admin", { payerName: '"><script>alert(1)</script>', amountNgn: 1, hasReceipt: false });
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).toContain("&lt;script&gt;");
  });

  it("colours each email by the order's state, as on the order page", () => {
    const bar = (hex: string) => `height="6" bgcolor="${hex}"`;
    expect(orderPlaced(order, bank, shop).html).toContain(bar("#f49518")); // ember: waiting for payment
    expect(orderPlaced({ ...order, status: "AWAITING_CONFIRMATION" }, bank, shop).html).toContain(bar("#0153b7")); // navy: checking
    expect(paymentReceived({ ...order, status: "PAID", paidNgn: 850_000, balanceNgn: 0 }, shop, 850_000).html).toContain(bar("#468318")); // green
    expect(statusChanged(order, shop, "CANCELLED")?.html).toContain(bar("#c62f1e")); // red
  });

  it("sends a plain-text copy with no markup, and the button's link written out", () => {
    const m = orderPlaced(order, bank, shop);
    expect(m.text).not.toMatch(/<[a-z]|\*\*/i);
    expect(m.text).toContain(`Open your order page:\n${order.link}`);
    expect(m.html).toContain(`href="${order.link}"`);
  });

  it("warns owners about a changed account, with both versions", () => {
    const m = ownersBankChanged(bank, { ...bank, accountNumber: "0000000000" }, "Someone", new Date("2026-10-31T10:00:00Z"));
    expect(m.text).toContain("1049984602");
    expect(m.text).toContain("0000000000");
    expect(m.text).toContain("Someone");
  });
});
