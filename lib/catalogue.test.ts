import { describe, expect, it, vi } from "vitest";

// catalogue.ts also holds the storefront queries; only its pure rules are exercised here.
vi.mock("./db", () => ({ db: {} }));

describe("catalogue rules", async () => {
  const { canBuyOnline, canOrderOnline, effectivePrice, orderMode } = await import("./catalogue");

  describe("effectivePrice", () => {
    it("is the sale price when there is one, else the normal price", () => {
      expect(effectivePrice({ priceNgn: 1_000_000, salePriceNgn: null })).toBe(1_000_000);
      expect(effectivePrice({ priceNgn: 1_000_000, salePriceNgn: 900_000 })).toBe(900_000);
    });

    it("is null when no price has been set, even if a sale price was left behind", () => {
      expect(effectivePrice({ priceNgn: null, salePriceNgn: null })).toBeNull();
      expect(effectivePrice({ priceNgn: null, salePriceNgn: 900_000 })).toBeNull();
    });
  });

  describe("canBuyOnline", () => {
    const inStock = { priceNgn: 550_000, stock: 3, availableOnRequest: false };

    it("needs a price, stock on the shelf and not being 'on request'", () => {
      expect(canBuyOnline(inStock)).toBe(true);
      expect(canBuyOnline({ ...inStock, priceNgn: null })).toBe(false);
      expect(canBuyOnline({ ...inStock, stock: 0 })).toBe(false);
      expect(canBuyOnline({ ...inStock, availableOnRequest: true })).toBe(false);
    });

    it("checks the quantity asked for", () => {
      expect(canBuyOnline(inStock, 3)).toBe(true);
      expect(canBuyOnline(inStock, 4)).toBe(false);
    });
  });

  describe("orderMode", () => {
    const shelf = { priceNgn: 550_000, stock: 3, availableOnRequest: false };
    const onRequest = { priceNgn: 550_000, stock: 0, availableOnRequest: true };

    it("is 'now' for priced stock on the shelf", () => {
      expect(orderMode(shelf)).toBe("now");
      expect(orderMode(shelf, 4)).toBeNull();
    });

    it("is 'request' for a priced item available on request, whatever the stock count says", () => {
      expect(orderMode(onRequest)).toBe("request");
      expect(orderMode(onRequest, 50)).toBe("request");
      expect(canOrderOnline(onRequest)).toBe(true);
      expect(canBuyOnline(onRequest)).toBe(false);
    });

    it("is null with no price, or when out of stock and not on request", () => {
      expect(orderMode({ ...onRequest, priceNgn: null })).toBeNull();
      expect(orderMode({ ...shelf, stock: 0 })).toBeNull();
      expect(canOrderOnline({ ...shelf, stock: 0 })).toBe(false);
    });
  });
});
