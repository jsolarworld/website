-- Bank transfer as the main payment method (2026-10-31): customers report their transfer, staff record what
-- actually arrived (part payments allowed), staff add charges such as the delivery cost agreed on WhatsApp, and
-- orders with items "available on request" wait for staff to confirm availability and price before payment.
-- Additive only, so the code deployed before this change keeps working until the new code goes live.
-- PaymentStatus.PROOF_SUBMITTED stays for now (old name for REPORTED); drop it in a later migration.

-- CreateEnum
CREATE TYPE "ChargeKind" AS ENUM ('DELIVERY', 'INSTALLATION', 'OTHER');

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_CONFIRMATION';

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'REPORTED';
ALTER TYPE "PaymentStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "amountPaidNgn" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'BANK_TRANSFER';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "onRequest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reserved" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "bankReference" TEXT,
ADD COLUMN     "payerName" TEXT,
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "receivedNgn" INTEGER,
ADD COLUMN     "rejectedReason" TEXT,
ADD COLUMN     "reportedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OrderCharge" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" "ChargeKind" NOT NULL,
    "label" TEXT NOT NULL,
    "amountNgn" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderCharge_orderId_idx" ON "OrderCharge"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_bankReference_key" ON "Payment"("bankReference");

-- AddForeignKey
ALTER TABLE "OrderCharge" ADD CONSTRAINT "OrderCharge_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
