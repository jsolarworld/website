/**
 * Submit every page in the live sitemap to IndexNow (Bing, and through it ChatGPT search and Copilot)
 * in one request. Run once after a big change (new price lists, a bulk price update, a CSV import):
 *
 *   pnpm seo:indexnow                      # the live site's sitemap
 *   pnpm seo:indexnow --dry                # list what would be sent
 *
 * Day to day, saving a product or post in the admin pings its own pages (lib/seo/indexnow.ts).
 */
import { submitIndexNow } from "../lib/seo/indexnow";
import { SITE } from "../lib/site";

async function main() {
  const dry = process.argv.includes("--dry");
  const res = await fetch(`${SITE.url}/sitemap.xml`);
  if (!res.ok) throw new Error(`${SITE.url}/sitemap.xml answered ${res.status}`);
  const urls = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  console.log(`${urls.length} URLs in ${SITE.url}/sitemap.xml`);
  if (dry) {
    for (const u of urls) console.log(u);
    return;
  }
  // The protocol takes up to 10,000 URLs per request.
  for (let i = 0; i < urls.length; i += 10_000) {
    const r = await submitIndexNow(urls.slice(i, i + 10_000));
    console.log(r.ok ? `Accepted (HTTP ${r.status}).` : `Not accepted (HTTP ${r.status}). Is ${SITE.url}/<key>.txt deployed?`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
