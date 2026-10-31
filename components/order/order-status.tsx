import type { ReactNode } from "react";
import { StatusBand, type StatusIconName } from "@/components/ui";
import { STATUS_LABEL, STATUS_TONE, type OrderStatus } from "@/lib/orders/rules";

/** One icon per order status, shown in its colour (STATUS_TONE) on the customer's page and in the admin. */
export const STATUS_ICON: Record<OrderStatus, StatusIconName> = {
  AWAITING_CONFIRMATION: "search",
  PENDING_PAYMENT: "clock",
  PAID: "check",
  PROCESSING: "box",
  READY_FOR_PICKUP: "store",
  OUT_FOR_DELIVERY: "truck",
  COMPLETED: "done",
  CANCELLED: "cross",
  REFUNDED: "undo",
};

/** The order's state at the top of its page, in the status's colour, with what happens next as children. */
export function OrderStatusBand({ status, title, className, children }: { status: OrderStatus; title?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <StatusBand tone={STATUS_TONE[status]} icon={STATUS_ICON[status]} label={STATUS_LABEL[status]} title={title} className={className}>
      {children}
    </StatusBand>
  );
}
