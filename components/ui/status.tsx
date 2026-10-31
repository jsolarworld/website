import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { BadgeTone } from "./badge";

/**
 * Status colour, used the same way everywhere an order or a payment shows its state (order page, invoice and
 * receipt, admin). Status colour is signal only (docs/DESIGN.md): the tone says what the state means, never decorates.
 *   brand (navy)    we are working on it        positive (grid green)  done, money in, good news
 *   warning (ember) the customer must act (pay)  danger (alert)         cancelled, not found, failed
 *   neutral (slate) closed, nothing to do        solar is not used for status: gold is the primary action
 */
export type StatusTone = BadgeTone;

export type StatusIconName = "search" | "clock" | "check" | "box" | "store" | "truck" | "done" | "cross" | "undo";

const band: Record<StatusTone, string> = {
  neutral: "border-slate-300 bg-slate-50",
  brand: "border-navy-200 bg-navy-50",
  solar: "border-solar-300 bg-solar-50",
  positive: "border-grid-300 bg-grid-50",
  warning: "border-ember-300 bg-ember-50",
  danger: "border-alert-100 bg-alert-50",
};

const ink: Record<StatusTone, string> = {
  neutral: "text-slate-800",
  brand: "text-navy-800",
  solar: "text-solar-900",
  positive: "text-grid-800",
  warning: "text-ember-700",
  danger: "text-alert-700",
};

const disc: Record<StatusTone, string> = {
  neutral: "bg-slate-600 text-white",
  brand: "bg-navy-600 text-white",
  solar: "bg-solar-400 text-navy-900",
  positive: "bg-grid-600 text-white",
  warning: "bg-ember-500 text-white",
  danger: "bg-alert-600 text-white",
};

const accent: Record<StatusTone, string> = {
  neutral: "border-l-slate-400",
  brand: "border-l-navy-600",
  solar: "border-l-solar-400",
  positive: "border-l-grid-600",
  warning: "border-l-ember-500",
  danger: "border-l-alert-600",
};

const stampInk: Record<StatusTone, string> = {
  neutral: "border-slate-600 text-slate-600",
  brand: "border-navy-700 text-navy-700",
  solar: "border-solar-700 text-solar-800",
  positive: "border-grid-700 text-grid-700",
  warning: "border-ember-600 text-ember-700",
  danger: "border-alert-700 text-alert-700",
};

/** A 4px coloured left edge for a card, a list item or a table cell, in the status's tone. */
export const statusAccent = (tone: StatusTone) => cn("border-l-4", accent[tone]);

/** The tone as a solid fill (a bar across the top of a document, a dot on a timeline). */
export const statusFill = (tone: StatusTone) => disc[tone].split(" ")[0];

/** The tone as text colour (an amount due, a state named in a sentence). */
export const statusInk = (tone: StatusTone) => ink[tone];

/** A small dot in the tone's colour, for timelines and lists. */
export function StatusDot({ tone, className }: { tone: StatusTone; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", statusFill(tone), className)} style={printColours} />;
}

/** Keep status colours when a page is printed or saved as PDF (browsers drop backgrounds by default). */
export const printColours = { printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } as const;

const PATHS: Record<StatusIconName, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="M20 20l-4.5-4.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  box: (
    <>
      <path d="M4 8l8-4 8 4v8l-8 4-8-4z" />
      <path d="M4 8l8 4 8-4M12 12v8" />
    </>
  ),
  store: (
    <>
      <path d="M4 10h16v9H4z" />
      <path d="M3 10l2-5h14l2 5M10 19v-5h4v5" />
    </>
  ),
  truck: (
    <>
      <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
      <circle cx="7" cy="17.5" r="1.5" />
      <circle cx="17" cy="17.5" r="1.5" />
    </>
  ),
  done: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </>
  ),
  cross: <path d="M7 7l10 10M17 7L7 17" />,
  undo: <path d="M9 14l-5-5 5-5M4 9h10a6 6 0 010 12h-3" />,
};

export function StatusIcon({ name, className }: { name: StatusIconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cn("size-5", className)}>
      {PATHS[name]}
    </svg>
  );
}

export interface StatusBandProps extends Omit<ComponentProps<"div">, "title"> {
  tone: StatusTone;
  icon: StatusIconName;
  /** The state in a few words, e.g. "Waiting for payment". */
  label: string;
  /** The headline, e.g. "Thank you. One more step: payment." */
  title?: ReactNode;
}

/**
 * The state of something at the top of its page: a tinted band, a coloured disc with an icon, the state's name in
 * the tone's colour, an optional headline, and one or two lines on what happens next (children).
 */
export function StatusBand({ tone, icon, label, title, className, children, ...props }: StatusBandProps) {
  return (
    <div role="status" className={cn("flex gap-4 rounded-lg border p-4 sm:p-5", band[tone], statusAccent(tone), className)} style={printColours} {...props}>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", disc[tone])}>
        <StatusIcon name={icon} />
      </span>
      <div className="min-w-0 space-y-1">
        <p className={cn("font-display text-micro uppercase", ink[tone])}>{label}</p>
        {title && <div className="text-title text-strong">{title}</div>}
        {children && <div className="text-sm text-default">{children}</div>}
      </div>
    </div>
  );
}

/**
 * The rubber stamp on an invoice or receipt: "PAID", "PAYMENT DUE", "CANCELLED". Big, bordered, slightly turned,
 * so the state of a printed document is clear at a glance.
 */
export function StatusStamp({ tone, children, className }: { tone: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn("inline-block -rotate-6 rounded-md border-4 px-3 py-1 font-display text-xl font-extrabold uppercase tracking-wider", stampInk[tone], className)}
      style={printColours}
    >
      {children}
    </span>
  );
}
