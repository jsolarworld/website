import { BotIdClient } from "botid/client";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/checkout-form";
import { Container, Notice, Panel, Price, Section, SectionHeader, buttonClass } from "@/components/ui";
import { CART_COOKIE, parseCart } from "@/lib/orders/cart";
import { expireStaleOrders, loadCart } from "@/lib/orders/service";
import { paystackAvailable } from "@/lib/settings";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default async function CheckoutPage() {
  await expireStaleOrders().catch(() => null);
  const cart = await loadCart(parseCart((await cookies()).get(CART_COOKIE)?.value));
  if (cart.lines.length === 0) redirect("/cart");
  const card = await paystackAvailable();

  return (
    <Section tone="page" className="py-10 sm:py-14">
      {/* Bot check on placing an order: a bank-transfer order holds stock without paying anything up front, so bots
          must not be able to fill the shop with fake orders. Loaded on this page only, to keep other pages light. */}
      <BotIdClient protect={[{ path: "/checkout", method: "POST" }]} />
      <Container>
        <SectionHeader eyebrow="Checkout" title={cart.needsConfirmation ? "Send your order" : "Place your order"} />
        {!cart.ok ? (
          <Notice tone="warning" className="mt-8" title="Some items in your cart need attention">
            <Link href="/cart" className={buttonClass({ variant: "link" })}>
              Go back to your cart
            </Link>
          </Notice>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
            <CheckoutForm paystack={card} needsConfirmation={cart.needsConfirmation} />
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <Panel className="p-5">
                <p className="font-display text-micro uppercase text-on-chassis-muted">Your order</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {cart.lines.map((l) => (
                    <li key={l.productId} className="flex justify-between gap-3">
                      <span>
                        {l.name} <span className="text-on-chassis-muted">× {l.quantity}</span>
                        {l.mode === "request" && <span className="block text-xs text-on-chassis-muted">Available on request</span>}
                      </span>
                      <span className="numeric">&#8358;{(l.unitPriceNgn * l.quantity).toLocaleString("en-NG")}</span>
                    </li>
                  ))}
                </ul>
                <hr className="my-4" />
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-on-chassis-muted">{cart.needsConfirmation ? "Total (we confirm it)" : "Total for the goods"}</span>
                  <Price amount={cart.subtotalNgn} size="lg" onChassis />
                </div>
                <p className="mt-3 text-xs text-on-chassis-muted">
                  No VAT added. Delivery is not included: if you want delivery, we agree the cost with you on WhatsApp. Your price is locked once payment is confirmed.
                </p>
              </Panel>
            </aside>
          </div>
        )}
      </Container>
    </Section>
  );
}
