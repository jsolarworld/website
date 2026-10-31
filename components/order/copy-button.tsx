"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

/** Copies a value (an account number, an amount) so nobody has to retype it in their bank app. */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (old browser, no permission): the value is on screen to copy by hand.
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className={cn("rounded-md border border-white/25 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/10 print:hidden", className)}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
