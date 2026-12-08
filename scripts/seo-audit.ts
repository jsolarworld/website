/**
 * SEO audit of every page in the sitemap (docs/SEO-PLAYBOOK.md, step 1).
 *
 *   pnpm seo:audit                          # against http://localhost:3000 (run `pnpm dev` first)
 *   pnpm seo:audit https://www.jsolarworld.com
 *   pnpm seo:audit http://localhost:3000 --products 20   # only the first 20 product pages
 *   pnpm seo:audit http://localhost:3000 --concurrency 2 # gentler on a slow machine or database
 *
 * Reads <base>/sitemap.xml (its live addresses are rewritten to <base>), fetches each page four at a
 * time and checks what search engines need: status 200, one <h1>, a unique title of sensible length,
 * a description, a canonical pointing at itself, no noindex, JSON-LD that parses, a share image.
 * Exits 1 when there is any error, so it can run before a deploy.
 */

type Level = "error" | "warn";
interface Issue {
  path: string;
  level: Level;
  message: string;
}

const args = process.argv.slice(2);
const base = (args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "http://localhost:3000").replace(/\/$/, "");
const productLimitArg = args.indexOf("--products");
const productLimit = productLimitArg >= 0 ? Number(args[productLimitArg + 1]) : Infinity;
const concurrencyArg = args.indexOf("--concurrency");
const concurrency = concurrencyArg >= 0 ? Math.max(1, Number(args[concurrencyArg + 1]) || 4) : 4;

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

const attr = (html: string, re: RegExp) => {
  const m = re.exec(html);
  return m ? decode(m[1]) : null;
};

async function audit(path: string, issues: Issue[], titles: Map<string, string[]>, types: Map<string, number>) {
  const add = (level: Level, message: string) => issues.push({ path, level, message });
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { redirect: "manual", headers: { "User-Agent": "jsw-seo-audit" } });
  } catch (e) {
    add("error", `fetch failed: ${(e as Error).message}`);
    return;
  }
  if (res.status !== 200) {
    add("error", `status ${res.status}${res.headers.get("location") ? ` -> ${res.headers.get("location")}` : ""}`);
    return;
  }
  const html = await res.text();

  const title = attr(html, /<title>([^<]*)<\/title>/);
  if (!title) add("error", "no <title>");
  else {
    if (title.length > 70) add("warn", `title is ${title.length} characters (Google shows about 60): "${title}"`);
    titles.set(title, [...(titles.get(title) ?? []), path]);
  }

  const description = attr(html, /<meta name="description" content="([^"]*)"/);
  if (!description) add("error", "no meta description");
  else if (description.length < 50 || description.length > 170) add("warn", `description is ${description.length} characters`);

  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  if (!canonical) add("error", "no canonical");
  else if (new URL(canonical).pathname !== path) add("error", `canonical points to ${canonical}`);

  const robots = attr(html, /<meta name="robots" content="([^"]*)"/);
  if (robots?.includes("noindex")) add("error", "noindex, but listed in the sitemap");

  const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) add("error", `${h1s} <h1> elements`);

  if (!/<meta property="og:image" content="/.test(html)) add("warn", "no og:image");

  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(m[1]);
      for (const t of [data["@type"]].flat()) if (t) types.set(t, (types.get(t) ?? 0) + 1);
    } catch {
      add("error", "JSON-LD does not parse");
    }
  }

  const noAlt = html.match(/<img(?![^>]*\balt=)[^>]*>/g)?.length ?? 0;
  if (noAlt > 0) add("warn", `${noAlt} <img> without alt`);
}

async function main() {
  const sitemap = await fetch(`${base}/sitemap.xml`);
  if (!sitemap.ok) throw new Error(`sitemap.xml answered ${sitemap.status}`);
  const all = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(decode(m[1])).pathname);
  let products = 0;
  const paths = all.filter((p) => !p.startsWith("/products/") || ++products <= productLimit);
  console.log(`Auditing ${paths.length} of ${all.length} sitemap pages on ${base}\n`);

  const issues: Issue[] = [];
  const titles = new Map<string, string[]>();
  const types = new Map<string, number>();
  const queue = [...paths];
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) await audit(p, issues, titles, types);
    }),
  );
  for (const [title, where] of titles) {
    if (where.length > 1) for (const path of where) issues.push({ path, level: "warn", message: `title shared with ${where.length - 1} other page(s): "${title}"` });
  }

  issues.sort((a, b) => (a.level === b.level ? a.path.localeCompare(b.path) : a.level === "error" ? -1 : 1));
  for (const i of issues) console.log(`${i.level === "error" ? "ERROR" : "warn "}  ${i.path}  ${i.message}`);
  const errors = issues.filter((i) => i.level === "error").length;
  console.log(
    `\n${paths.length} pages, ${errors} errors, ${issues.length - errors} warnings. Structured data: ${[...types].map(([t, n]) => `${t} ${n}`).join(", ") || "none"}`,
  );
  process.exit(errors > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
