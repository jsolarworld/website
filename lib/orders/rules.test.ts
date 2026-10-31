import { randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addLine, cartCount, parseCart, removeLine, serializeCart, setQuantity } from "./cart";
import { evaluateVerification } from "./paystack";
import {
  applyPayment,
  canTransition,
  holdAfterReport,
  isExpired,
  isReported,
  makeOrderNumber,
  nextStatuses,
  normalizeOrderNumber,
  orderMoney,
  orderToken,
  orderTotals,
  toKobo,
  verifyOrderToken,
} from "./rules";

describe("orderMoney", () => {
  const items = [{ unitPriceNgn: 1_000_000, quantity: 1 }, { unitPriceNgn: 25_000, quantity: 4 }];

  it("adds charges to the items and keeps delivery apart for reporting", () => {
    const m = orderMoney(items, [{ kind: "DELIVERY", amountNgn: 35_000 }, { kind: "INSTALLATION", amountNgn: 80_000 }], 0);
    expect(m).toEqual({ subtotalNgn: 1_100_000, chargesNgn: 115_000, deliveryFeeNgn: 35_000, taxNgn: 0, totalNgn: 1_215_000, paidNgn: 0, balanceNgn: 1_215_000 });
  });

  it("subtracts what was paid, and goes negative when overpaid", () => {
    expect(orderMoney(items, [], 600_000).balanceNgn).toBe(500_000);
    expect(orderMoney(items, [], 1_150_000).balanceNgn).toBe(-50_000);
  });
});

describe("applyPayment", () => {
  const order = (status: Parameters<typeof applyPayment>[0]["status"], amountPaidNgn = 0) => ({ status, totalNgn: 1_000_000, amountPaidNgn });

  it("pays an order when the money covers it, including in several transfers", () => {
    expect(applyPayment(order("PENDING_PAYMENT"), 1_000_000)).toMatchObject({ outcome: "paid", balanceNgn: 0, overpaidNgn: 0 });
    expect(applyPayment(order("PENDING_PAYMENT"), 400_000)).toMatchObject({ outcome: "part", paidNgn: 400_000, balanceNgn: 600_000 });
    expect(applyPayment(order("PENDING_PAYMENT", 400_000), 600_000)).toMatchObject({ outcome: "paid", paidNgn: 1_000_000 });
  });

  it("reports an overpayment instead of hiding it", () => {
    expect(applyPayment(order("PENDING_PAYMENT"), 1_050_000)).toMatchObject({ outcome: "paid", overpaidNgn: 50_000 });
  });

  it("only records money on an order already paid or further along (e.g. a delivery charge added later)", () => {
    expect(applyPayment(order("PAID", 1_000_000), 30_000).outcome).toBe("recorded");
    expect(applyPayment(order("OUT_FOR_DELIVERY", 970_000), 30_000)).toMatchObject({ outcome: "recorded", balanceNgn: 0 });
  });

  it("separates late money that covers a cancelled order from money that does not", () => {
    expect(applyPayment(order("CANCELLED"), 1_000_000).outcome).toBe("late");
    expect(applyPayment(order("CANCELLED"), 300_000).outcome).toBe("late-part");
  });
});

describe("expiry", () => {
  const now = new Date("2026-10-31T12:00:00Z");
  const past = new Date("2026-10-31T11:00:00Z");

  it("expires an unpaid order whose hold ran out, and nothing else", () => {
    expect(isExpired({ status: "PENDING_PAYMENT", expiresAt: past, amountPaidNgn: 0 }, now)).toBe(true);
    expect(isExpired({ status: "PENDING_PAYMENT", expiresAt: new Date("2026-10-31T13:00:00Z"), amountPaidNgn: 0 }, now)).toBe(false);
    expect(isExpired({ status: "PENDING_PAYMENT", expiresAt: null, amountPaidNgn: 0 }, now)).toBe(false);
    expect(isExpired({ status: "AWAITING_CONFIRMATION", expiresAt: past, amountPaidNgn: 0 }, now)).toBe(false);
  });

  it("never expires an order with money in", () => {
    expect(isExpired({ status: "PENDING_PAYMENT", expiresAt: past, amountPaidNgn: 1 }, now)).toBe(false);
  });

  it("stretches the hold when a transfer is reported, but never shortens it", () => {
    expect(holdAfterReport(past, now, 72)).toEqual(new Date("2026-11-03T12:00:00Z"));
    const later = new Date("2026-11-10T00:00:00Z");
    expect(holdAfterReport(later, now, 72)).toEqual(later);
    expect(holdAfterReport(null, now, 1)).toEqual(new Date("2026-10-31T13:00:00Z"));
  });

  it("treats the old receipt status as a reported transfer", () => {
    expect(isReported("REPORTED")).toBe(true);
    expect(isReported("PROOF_SUBMITTED")).toBe(true);
    expect(isReported("PENDING")).toBe(false);
  });
});

describe("cart", () => {
  it("round-trips and ignores hostile input", () => {
    const lines = [{ productId: "p1", quantity: 2 }, { productId: "p2", quantity: 1 }];
    expect(parseCart(serializeCart(lines))).toEqual(lines);
    expect(parseCart("not json")).toEqual([]);
    expect(parseCart('{"a":1}')).toEqual([]);
    expect(parseCart(undefined)).toEqual([]);
    expect(parseCart(JSON.stringify([["p", -1], ["q", 1.5], [5, 1], ["ok", 3], ["ok", 9]]))).toEqual([{ productId: "ok", quantity: 3 }]);
  });

  it("caps quantity and line count", () => {
    expect(parseCart(JSON.stringify([["p", 5000]]))[0].quantity).toBe(99);
    const many = Array.from({ length: 80 }, (_, i) => [`p${i}`, 1]);
    expect(parseCart(JSON.stringify(many))).toHaveLength(30);
  });

  it("adds, merges, sets and removes lines", () => {
    let c = addLine([], "a", 1);
    c = addLine(c, "a", 2);
    c = addLine(c, "b", 1);
    expect(c).toEqual([{ productId: "a", quantity: 3 }, { productId: "b", quantity: 1 }]);
    expect(cartCount(c)).toBe(4);
    expect(setQuantity(c, "a", 5)[0].quantity).toBe(5);
    expect(setQuantity(c, "a", 0)).toHaveLength(1);
    expect(removeLine(c, "b")).toHaveLength(1);
  });
});

describe("money", () => {
  it("converts naira to kobo exactly", () => {
    expect(toKobo(1_000_000)).toBe(100_000_000);
    expect(toKobo(1)).toBe(100);
  });

  it("totals lines from database prices", () => {
    expect(orderTotals([{ unitPriceNgn: 1_000_000, quantity: 1 }, { unitPriceNgn: 25_000, quantity: 4 }])).toEqual({
      subtotalNgn: 1_100_000,
      deliveryFeeNgn: 0,
      taxNgn: 0,
      totalNgn: 1_100_000,
    });
    expect(orderTotals([{ unitPriceNgn: 100, quantity: 2 }], 500, 0).totalNgn).toBe(700);
  });
});

describe("order numbers and tokens", () => {
  it("makes readable, unambiguous numbers", () => {
    for (let i = 0; i < 100; i++) expect(makeOrderNumber(randomInt)).toMatch(/^JSW-[2-9A-HJKMNP-Z]{7}$/);
  });

  it("normalises typed numbers", () => {
    expect(normalizeOrderNumber("  jsw-ab c2345 ")).toBe("JSW-ABC2345");
  });

  it("accepts only the right token for the right order", () => {
    const t = orderToken("JSW-AAAAAAA", "secret");
    expect(verifyOrderToken("JSW-AAAAAAA", t, "secret")).toBe(true);
    expect(verifyOrderToken("JSW-BBBBBBB", t, "secret")).toBe(false);
    expect(verifyOrderToken("JSW-AAAAAAA", t, "other-secret")).toBe(false);
    expect(verifyOrderToken("JSW-AAAAAAA", "", "secret")).toBe(false);
    expect(verifyOrderToken("JSW-AAAAAAA", undefined, "secret")).toBe(false);
    expect(verifyOrderToken("JSW-AAAAAAA", t.slice(0, -1), "secret")).toBe(false);
  });
});

describe("status machine", () => {
  it("only lets an unpaid order be cancelled, never marked paid by hand", () => {
    expect(nextStatuses("PENDING_PAYMENT")).toEqual(["CANCELLED"]);
    expect(canTransition("PENDING_PAYMENT", "PAID")).toBe(false);
  });

  it("moves an order waiting for confirmation on only through the confirm form", () => {
    expect(nextStatuses("AWAITING_CONFIRMATION")).toEqual(["CANCELLED"]);
    expect(canTransition("AWAITING_CONFIRMATION", "PENDING_PAYMENT")).toBe(false);
    expect(canTransition("AWAITING_CONFIRMATION", "PAID")).toBe(false);
  });

  it("follows the fulfilment path and locks final states", () => {
    expect(canTransition("PAID", "PROCESSING")).toBe(true);
    expect(canTransition("PROCESSING", "OUT_FOR_DELIVERY")).toBe(true);
    expect(canTransition("READY_FOR_PICKUP", "COMPLETED")).toBe(true);
    expect(canTransition("COMPLETED", "PROCESSING")).toBe(false);
    expect(nextStatuses("CANCELLED")).toEqual([]);
    expect(nextStatuses("REFUNDED")).toEqual([]);
  });
});

describe("evaluateVerification", () => {
  const expected = { reference: "REF1", amountNgn: 1_000_000 };
  const ok = { status: "success", reference: "REF1", amount: 100_000_000, currency: "NGN" };

  it("accepts an exact successful payment", () => {
    expect(evaluateVerification(expected, ok)).toEqual({ kind: "success" });
  });

  it("rejects the wrong amount in either direction", () => {
    expect(evaluateVerification(expected, { ...ok, amount: 100_000 }).kind).toBe("failed");
    expect(evaluateVerification(expected, { ...ok, amount: 200_000_000 }).kind).toBe("failed");
  });

  it("rejects a different reference or currency", () => {
    expect(evaluateVerification(expected, { ...ok, reference: "OTHER" }).kind).toBe("failed");
    expect(evaluateVerification(expected, { ...ok, currency: "USD" }).kind).toBe("failed");
  });

  it("treats abandoned and ongoing payments as pending, and failures as failed", () => {
    expect(evaluateVerification(expected, { ...ok, status: "abandoned" }).kind).toBe("pending");
    expect(evaluateVerification(expected, { ...ok, status: "ongoing" }).kind).toBe("pending");
    expect(evaluateVerification(expected, { ...ok, status: "failed" }).kind).toBe("failed");
    expect(evaluateVerification(expected, null).kind).toBe("pending");
  });
});
