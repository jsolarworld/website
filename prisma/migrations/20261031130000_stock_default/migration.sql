-- Owner decision 2026-10-31: every product is in stock and can be bought online by default (DEFAULT_STOCK in
-- lib/admin/product-form.ts). Staff lower the stock, or tick "available on request", where that is not true.
ALTER TABLE "Product" ALTER COLUMN "stock" SET DEFAULT 1000;
