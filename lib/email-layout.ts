import { SITE, telLink } from "./site";

/**
 * The look of every email the site sends: the logo on the masthead blue, a bar in the status colour, a white card
 * with the state, a headline and the content, and the shop's details in a navy footer. Pure (no sending), so every
 * email is tested and previewed without a mail server.
 *
 * Each email is written once, as blocks, and rendered twice: as HTML (tables and inline styles, the only layout
 * that holds up in Gmail, Outlook and phone mail apps) and as plain text (sent alongside, for mail apps that show
 * text only and for spam filters). Everything a customer or staff member typed is escaped before it enters the HTML.
 *
 * `**words**` inside a paragraph, row value or callout is shown in bold (and plain in the text version).
 */

export type MailTone = "brand" | "warning" | "positive" | "danger" | "neutral";

export interface MailRow {
  label: string;
  value: string;
  /** Bold value. */
  strong?: boolean;
  /** A large value (the amount to pay, the account number). */
  big?: boolean;
  /** Colour the value in this tone (e.g. what is still to pay). */
  tone?: MailTone;
  /** A thin line above this row (before a total). */
  rule?: boolean;
}

export type MailBlock =
  | { type: "p"; text: string; muted?: boolean }
  /** Label and value side by side (an items list, facts); `stacked` puts each label above its value, in a box. */
  | { type: "rows"; title?: string; rows: MailRow[]; stacked?: boolean }
  | { type: "list"; title?: string; items: string[] }
  | { type: "callout"; tone: MailTone; title?: string; text: string }
  /** The one gold button of the email. */
  | { type: "button"; label: string; href: string }
  | { type: "link"; label: string; href: string };

export interface MailContent {
  subject: string;
  /** The grey line inbox lists show after the subject. */
  preheader: string;
  /** The state in a few words, in its colour (the same colours as the order pages: STATUS_TONE). */
  status: { tone: MailTone; label: string };
  heading: string;
  /** Shown top right of the header, e.g. "Order JSW-ABC2345". */
  reference?: string;
  blocks: MailBlock[];
  audience: "customer" | "staff";
}

export interface Mail {
  subject: string;
  text: string;
  html: string;
}

// The site's tokens (app/globals.css), as hex: mail apps know nothing of CSS variables.
const C = {
  paper: "#fbfaf6",
  card: "#ffffff",
  line: "#e2e6ec",
  ink: "#1a202b",
  body: "#3f4959",
  muted: "#6f7c91",
  masthead: "#bfd7fe",
  navy: "#032f7f",
  navyDeep: "#08245f",
  onNavy: "#dbe8fe",
  gold: "#fcd012",
  link: "#0153b7",
};

const TONES: Record<MailTone, { solid: string; bg: string; line: string; ink: string }> = {
  brand: { solid: "#0153b7", bg: "#eff5ff", line: "#bfd7fe", ink: "#073f96" },
  warning: { solid: "#f49518", bg: "#fff6ed", line: "#fbb765", ink: "#b25c0b" },
  positive: { solid: "#468318", bg: "#f3fbe9", line: "#a1da68", ink: "#376417" },
  danger: { solid: "#c62f1e", bg: "#fef3f1", line: "#fde0dd", ink: "#a32316" },
  neutral: { solid: "#545f73", bg: "#f6f7f9", line: "#cbd2dd", ink: "#3f4959" },
};

const FONT = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY = "Archivo,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * The header logo: the site's own transparent logo (1993 x 963, 64 KB). A mail app fetches it over the internet, so
 * it always comes from a public https address: the live site when the site address is a local one (development).
 */
const ASSETS = SITE.url.startsWith("https://") ? SITE.url : "https://www.jsolarworld.com";
const LOGO = { src: `${ASSETS}/j-solar-world-logo-transparent.png`, width: 150, height: 72 };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** `**bold**` to <strong>, everything else escaped. */
const rich = (s: string) =>
  s
    .split("**")
    .map((part, i) => (i % 2 ? `<strong style="color:${C.ink};font-weight:700">${esc(part)}</strong>` : esc(part)))
    .join("");
const plain = (s: string) => s.replaceAll("**", "");

const table = (style: string, inner: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${style}">${inner}</table>`;

const caption = (title: string) =>
  `<p style="margin:0 0 8px;font-family:${DISPLAY};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.muted}">${esc(title)}</p>`;

function rowsHtml(b: Extract<MailBlock, { type: "rows" }>): string {
  const head = b.title ? caption(b.title) : "";
  if (b.stacked) {
    const cells = b.rows
      .map((r, i) => {
        const size = r.big ? "font-size:24px;line-height:30px;letter-spacing:0.02em" : "font-size:17px;line-height:24px";
        return (
          `<tr><td style="padding:${i ? 12 : 0}px 0 0">` +
          `<p style="margin:0;font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${C.muted}">${esc(r.label)}</p>` +
          `<p style="margin:2px 0 0;${size};font-weight:${r.strong || r.big ? 700 : 600};color:${r.tone ? TONES[r.tone].ink : C.navyDeep}">${rich(r.value)}</p>` +
          `</td></tr>`
        );
      })
      .join("");
    return `<div style="margin:0 0 20px">${head}${table(`background:${TONES.brand.bg};border:1px solid ${TONES.brand.line};border-radius:10px`, `<tr><td style="padding:18px 20px">${table("", cells)}</td></tr>`)}</div>`;
  }
  const cells = b.rows
    .map((r) => {
      const top = r.rule ? `border-top:1px solid ${C.line};` : "";
      const weight = r.strong ? 700 : 400;
      const colour = r.tone ? TONES[r.tone].ink : r.strong ? C.ink : C.body;
      // Amounts stay on one line; anything longer (an address, an account name) may wrap on a phone.
      const nowrap = plain(r.value).startsWith("₦") ? "white-space:nowrap;" : "";
      return (
        `<tr>` +
        `<td valign="top" style="${top}padding:8px 12px 8px 0;font-size:15px;line-height:22px;font-weight:${weight};color:${r.strong ? C.ink : C.body}">${rich(r.label)}</td>` +
        `<td valign="top" align="right" style="${top}padding:8px 0;font-size:${r.big ? 20 : 15}px;line-height:22px;font-weight:${weight};color:${colour};text-align:right;${nowrap}">${rich(r.value)}</td>` +
        `</tr>`
      );
    })
    .join("");
  return `<div style="margin:0 0 20px">${head}${table(`border-top:1px solid ${C.line};border-bottom:1px solid ${C.line}`, cells)}</div>`;
}

function blockHtml(b: MailBlock): string {
  switch (b.type) {
    case "p":
      return `<p style="margin:0 0 16px;font-size:${b.muted ? 14 : 16}px;line-height:${b.muted ? 21 : 24}px;color:${b.muted ? C.muted : C.body}">${rich(b.text)}</p>`;
    case "rows":
      return rowsHtml(b);
    case "list":
      return (
        `<div style="margin:0 0 16px">${b.title ? caption(b.title) : ""}<ul style="margin:0;padding:0 0 0 20px">` +
        b.items.map((i) => `<li style="margin:0 0 6px;font-size:15px;line-height:22px;color:${C.body}">${rich(i)}</li>`).join("") +
        `</ul></div>`
      );
    case "callout": {
      const t = TONES[b.tone];
      const title = b.title ? `<p style="margin:0 0 4px;font-size:15px;line-height:22px;font-weight:700;color:${t.ink}">${esc(b.title)}</p>` : "";
      return table(
        "margin:0 0 20px",
        `<tr><td style="background:${t.bg};border-left:4px solid ${t.solid};border-radius:6px;padding:14px 16px">${title}<p style="margin:0;font-size:15px;line-height:22px;color:${C.body}">${rich(b.text)}</p></td></tr>`,
      );
    }
    case "button":
      return (
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px"><tr>` +
        `<td align="center" bgcolor="${C.gold}" style="border-radius:8px;background:${C.gold}">` +
        `<a href="${esc(b.href)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:700;color:${C.navyDeep};text-decoration:none;border-radius:8px">${esc(b.label)}</a>` +
        `</td></tr></table>`
      );
    case "link":
      return `<p style="margin:0 0 16px;font-size:15px;line-height:22px"><a href="${esc(b.href)}" target="_blank" style="color:${C.link};text-decoration:underline">${esc(b.label)}</a></p>`;
  }
}

function blockText(b: MailBlock): string {
  switch (b.type) {
    case "p":
      return plain(b.text);
    case "rows":
      return [b.title ? `${b.title}:` : null, ...b.rows.map((r) => `${plain(r.label)}: ${plain(r.value)}`)].filter(Boolean).join("\n");
    case "list":
      return [b.title ? `${b.title}:` : null, ...b.items.map((i) => `- ${plain(i)}`)].filter(Boolean).join("\n");
    case "callout":
      return b.title ? `${b.title}: ${plain(b.text)}` : plain(b.text);
    case "button":
    case "link":
      return `${b.label}:\n${b.href}`;
  }
}

const SITE_HOST = SITE.url.replace(/^https?:\/\//, "");

function footerHtml(audience: MailContent["audience"]): string {
  const phones = SITE.phones.map((p) => `<a href="${telLink(p)}" style="color:#ffffff;text-decoration:none">${p}</a>`).join(" &nbsp;·&nbsp; ");
  const small =
    audience === "customer"
      ? `You received this email because you placed an order at ${esc(SITE_HOST)}. Our account number never changes: if anyone sends you a different one, do not pay, and call us.`
      : `Sent to ${esc(SITE.shortName)} staff by ${esc(SITE_HOST)}.`;
  return (
    `<tr><td bgcolor="${C.navy}" style="background:${C.navy};border-radius:0 0 12px 12px;padding:24px 28px">` +
    `<p style="margin:0;font-family:${DISPLAY};font-size:16px;line-height:22px;font-weight:800;color:#ffffff">${esc(SITE.name)}</p>` +
    `<p style="margin:2px 0 14px;font-size:13px;line-height:18px;color:${C.gold}">${esc(SITE.slogan)}</p>` +
    `<p style="margin:0;font-size:13px;line-height:21px;color:${C.onNavy}">${esc(SITE.address)}<br>${phones}<br>${esc(SITE.hours)}<br>` +
    `<a href="${esc(SITE.url)}" style="color:#ffffff;text-decoration:underline">${esc(SITE_HOST)}</a></p>` +
    `</td></tr>` +
    `<tr><td style="padding:16px 28px 0;font-size:12px;line-height:18px;color:${C.muted};text-align:center">${small}</td></tr>`
  );
}

export function renderHtml(m: MailContent): string {
  const t = TONES[m.status.tone];
  const pill =
    `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${t.bg};border:1px solid ${t.line};` +
    `font-family:${DISPLAY};font-size:12px;line-height:14px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${t.ink}">` +
    `<span style="color:${t.solid}">&#9679;</span>&nbsp; ${esc(m.status.label)}</span>`;
  const reference = m.reference
    ? `<td align="right" valign="middle" style="font-family:${FONT};font-size:13px;line-height:18px;font-weight:700;color:${C.navy}">${esc(m.reference)}</td>`
    : "";
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">`,
    `<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">`,
    `<title>${esc(m.subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">`,
    // The inbox preview line, then padding so the list does not go on to show the email's first words.
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${C.paper}">${esc(m.preheader)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px 32px">`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:${FONT};border-collapse:separate">`,
    // Header: the logo on the masthead blue, as on the website.
    `<tr><td bgcolor="${C.masthead}" style="background:${C.masthead};border-radius:12px 12px 0 0;padding:16px 28px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle">`,
    `<a href="${esc(SITE.url)}" target="_blank"><img src="${esc(LOGO.src)}" width="${LOGO.width}" height="${LOGO.height}" alt="${esc(SITE.name)}" style="display:block;border:0;outline:none;width:${LOGO.width}px;height:auto"></a>`,
    `</td>${reference}</tr></table></td></tr>`,
    // The status colour, edge to edge.
    `<tr><td height="6" bgcolor="${t.solid}" style="height:6px;line-height:6px;font-size:0;background:${t.solid}">&nbsp;</td></tr>`,
    `<tr><td bgcolor="${C.card}" style="background:${C.card};border-left:1px solid ${C.line};border-right:1px solid ${C.line};padding:28px 28px 8px">`,
    pill,
    `<h1 style="margin:14px 0 20px;font-family:${DISPLAY};font-size:26px;line-height:32px;font-weight:800;color:${C.navyDeep}">${esc(m.heading)}</h1>`,
    ...m.blocks.map(blockHtml),
    `</td></tr>`,
    footerHtml(m.audience),
    `</table></td></tr></table></body></html>`,
  ].join("");
}

export function renderText(m: MailContent): string {
  const sign = [SITE.name, SITE.address, SITE.phones.join(" / "), SITE_HOST].join("\n");
  return `${m.heading}\n\n${m.blocks.map(blockText).join("\n\n")}\n\n--\n${sign}\n`;
}

export function renderMail(m: MailContent): Mail {
  return { subject: m.subject, text: renderText(m), html: renderHtml(m) };
}
