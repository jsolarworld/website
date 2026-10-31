"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { orderMode } from "@/lib/catalogue";
import { db } from "@/lib/db";
import { CART_COOKIE, addLine, parseCart, removeLine, serializeCart, setQuantity, type CartLine } from "@/lib/orders/cart";

async function readCart(): Promise<CartLine[]> {
  return parseCart((await cookies()).get(CART_COOKIE)?.value);
}

async function writeCart(lines: CartLine[]) {
  // Not httpOnly on purpose: the header reads it to show the item count. It holds ids and quantities only, never prices.
  (await cookies()).set(CART_COOKIE, serializeCart(lines), {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: false,
  });
}

export async function addToCart(formData: FormData) {
  const productId = String(formData.get("productId") ?? "");
  const quantity = Number(formData.get("quantity") ?? 1);
  // Only products that can be ordered online go in the cart: on the shelf, or priced and "available on request"
  // (staff confirm those before the customer pays). The same rule as every "Add to cart" button: orderMode.
  const p = await db.product.findFirst({
    where: { id: productId, status: "PUBLISHED" },
    select: { id: true, priceNgn: true, stock: true, availableOnRequest: true },
  });
  if (p && orderMode(p)) await writeCart(addLine(await readCart(), p.id, quantity));
  redirect("/cart");
}

export async function updateCartLine(formData: FormData) {
  const productId = String(formData.get("productId") ?? "");
  await writeCart(setQuantity(await readCart(), productId, Number(formData.get("quantity"))));
  redirect("/cart");
}

export async function removeCartLine(formData: FormData) {
  await writeCart(removeLine(await readCart(), String(formData.get("productId") ?? "")));
  redirect("/cart");
}
