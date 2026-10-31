import { describe, expect, it } from "vitest";
import { parseChargeForm, parseConfirmOrderForm, parseLagosDateTime, parseNaira, parseReceivedForm, parseRejectForm, parseReportForm, toLagosInput } from "./payment-form";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("parseNaira", () => {
  it("reads amounts the way people type them", () => {
    expect(parseNaira("1250000")).toBe(1_250_000);
    expect(parseNaira("1,250,000")).toBe(1_250_000);
    expect(parseNaira("₦ 1 250 000")).toBe(1_250_000);
    expect(parseNaira("1250000.00")).toBe(1_250_000);
    expect(parseNaira("NGN450000")).toBe(450_000);
  });

  it("refuses anything that is not a whole positive amount", () => {
    for (const bad of ["", "0", "-5", "1.5m", "12.50", "abc", "1e6", "9999999999"]) expect(parseNaira(bad)).toBeNull();
  });
});

describe("Lagos date-times", () => {
  it("reads a datetime-local value as Lagos time (UTC+1) and writes it back", () => {
    const d = parseLagosDateTime("2026-10-31T14:05");
    expect(d?.toISOString()).toBe("2026-10-31T13:05:00.000Z");
    expect(toLagosInput(d!)).toBe("2026-10-31T14:05");
    expect(parseLagosDateTime("31/10/2026")).toBeNull();
  });
});

describe("parseReportForm", () => {
  it("needs the payer's name and the amount sent", () => {
    const r = parseReportForm(form({ payerName: " Chinedu Okafor ", amount: "450,000" }));
    expect(r).toEqual({ ok: true, data: { payerName: "Chinedu Okafor", amountNgn: 450_000 } });
    const bad = parseReportForm(form({ payerName: "Al", amount: "" }));
    expect(!bad.ok && Object.keys(bad.errors).sort()).toEqual(["amount", "payerName"]);
  });
});

describe("parseReceivedForm", () => {
  const good = { receivedNgn: "450000", bankReference: " 0000 1234 5678 ", payerName: "CHINEDU OKAFOR", receivedAt: "2026-10-31T09:30", funds: "on" };

  it("accepts what staff saw in the bank, and normalises the bank reference", () => {
    const r = parseReceivedForm(form(good));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.receivedNgn).toBe(450_000);
      expect(r.data.bankReference).toBe("000012345678");
      expect(r.data.receivedAt?.toISOString()).toBe("2026-10-31T08:30:00.000Z");
    }
  });

  it("requires the tick that says the bank account was checked", () => {
    const r = parseReceivedForm(form({ ...good, funds: "" }));
    expect(!r.ok && r.errors.funds).toBeTruthy();
  });

  it("allows an empty reference and time, but not a too-short reference or a future time", () => {
    expect(parseReceivedForm(form({ ...good, bankReference: "", receivedAt: "" })).ok).toBe(true);
    expect(parseReceivedForm(form({ ...good, bankReference: "123" })).ok).toBe(false);
    expect(parseReceivedForm(form({ ...good, receivedAt: "2099-01-01T00:00" })).ok).toBe(false);
  });
});

describe("parseRejectForm", () => {
  it("asks for a reason the customer can act on", () => {
    expect(parseRejectForm(form({ reason: "no" })).ok).toBe(false);
    expect(parseRejectForm(form({ reason: "No transfer from this name today" })).ok).toBe(true);
  });
});

describe("parseChargeForm", () => {
  it("names a delivery charge by itself, and needs a description for 'other'", () => {
    expect(parseChargeForm(form({ kind: "DELIVERY", amountNgn: "35000" }))).toEqual({ ok: true, data: { kind: "DELIVERY", label: "Delivery", amountNgn: 35_000 } });
    expect(parseChargeForm(form({ kind: "DELIVERY", label: "Delivery to Ibadan", amountNgn: "35000" }))).toMatchObject({ ok: true, data: { label: "Delivery to Ibadan" } });
    expect(parseChargeForm(form({ kind: "OTHER", amountNgn: "5000" })).ok).toBe(false);
    expect(parseChargeForm(form({ kind: "DISCOUNT", amountNgn: "5000" })).ok).toBe(false);
    expect(parseChargeForm(form({ kind: "DELIVERY", amountNgn: "-5000" })).ok).toBe(false);
  });
});

describe("parseConfirmOrderForm", () => {
  it("reads only the order's own items, with a price for each one kept", () => {
    const r = parseConfirmOrderForm(form({ keep_a: "on", price_a: "1,100,000", price_b: "20000", keep_x: "on", price_x: "1" }), ["a", "b"]);
    expect(r).toEqual({
      ok: true,
      data: [
        { itemId: "a", keep: true, unitPriceNgn: 1_100_000 },
        { itemId: "b", keep: false, unitPriceNgn: 20_000 },
      ],
    });
  });

  it("refuses to confirm with nothing kept, or a kept item without a price", () => {
    expect(parseConfirmOrderForm(form({}), ["a"]).ok).toBe(false);
    const r = parseConfirmOrderForm(form({ keep_a: "on", price_a: "" }), ["a"]);
    expect(!r.ok && r.errors.price_a).toBeTruthy();
  });
});
