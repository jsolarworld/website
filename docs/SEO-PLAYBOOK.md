# SEO, AEO and GEO playbook

How J Solar World gets found on Google (SEO), in Google's AI answers and answer boxes (AEO), and in
ChatGPT, Perplexity, Copilot and Gemini (GEO). Each step below is a prompt to paste into Claude Code in
this repo, with what "done" means. Steps 1 to 9 were first run on 2026-12-07; run 10 and 11 every month.

## Where we started (2026-12-07)

- A two-month-old domain (bought 2026-10-14). A web search for "jsolarworld.com" returned no page from
  the site, so Google knows little or nothing about it yet. Nothing in code can change that by itself: see
  "What a person has to do" at the end.
- 186 published products, 146 priced, 76 with no description, 0 with an SEO title, 10 with a warranty
  line. 16 categories (3 empty, none with an intro), 23 brands (17 with products). 0 blog posts,
  0 testimonials, 0 visible services (all four are hidden in `/admin/bookings`).
- Category pages and `/products` had no `<h1>` (`SectionHeader` always drew an `<h2>`), a title that
  was only the category name ("Inverters — J Solar World") and no structured data.
- Every page that did not set its own Open Graph tags said `og:url = home page`, and nothing but product
  and blog pages had a share picture, so a category link pasted into WhatsApp showed no image.
- Product pages linked to nothing but their category: no related products, no brand page, no size page.
- No brand pages, no size pages, no price lists, no FAQ content, no `llms.txt`, no Bing submission.

## The strategy, in one paragraph

Nigerians search `<size> <product> price in Nigeria` ("5kva inverter price in Nigeria", "10kwh lithium
battery price"). The first page for those searches is price-list pages (Finelib, NaijaTechGuide, Lento)
and marketplace filter pages (Jiji's `/lagos/power-inverters/5kva`). This shop has what those pages
only estimate: real prices, from a real shop in Alaba, updated by staff. So every category, size and
brand gets a **live price list** built from the database, with the month in the title and the answers
to the common questions written as plain sentences that AI tools can quote. Product pages answer "how
much, in stock, delivery, warranty" in one place, and every page links to its neighbours. The
long-tail (brand + size + model) is winnable within months; the broad head terms ("inverter price in
Nigeria") are owned by Jiji and Jumia and take reviews, links and time. Tell the client that plainly.

## Rules every prompt follows

- Facts come from the database, `lib/site.ts` or the owner's verified answers (CLAUDE.md). Never invent a
  specification, a stock count, a price, a year in business or a review. General technical guidance
  (what kVA means, lithium against tubular) is fine when it is correct and hedged.
- No fake reviews, no `aggregateRating` until real reviews exist, no hidden text, no doorway pages:
  a programmatic page exists only when it has at least two real products to list.
- Every public page: one `<h1>`, a title that says what the searcher typed, a canonical, and structured
  data that matches what is visible.

---

## 1. Build an SEO audit you can re-run

```text
You are a technical SEO engineer. Add scripts/seo-audit.ts and a `pnpm seo:audit [baseUrl]` script
(default http://localhost:3000). It reads <baseUrl>/sitemap.xml (rewriting the live origin to the base
URL), fetches every page four at a time, and checks: status 200; exactly one <h1>; a <title> of at most
70 characters, unique across the site; a meta description of 50 to 170 characters; a canonical equal to
the page's own path; no noindex on any page that is in the sitemap; every JSON-LD block parses; an
og:image is present. Print one line per problem (error or warning) and a summary, and exit 1 on any
error. No new dependencies: parse with regular expressions. Run it against the dev server and report.
```

Done when: `pnpm seo:audit` runs clean against `pnpm dev` (warnings allowed, no errors).
Status 2026-12-07: built (`scripts/seo-audit.ts`, with `--products N` and `--concurrency N`).

## 2. Site-wide foundation: entity, share cards, hygiene

```text
You are a technical SEO lead. In this Next 16 app (read node_modules/next/dist/docs first):
1. Turn the LocalBusiness JSON-LD in lib/site.ts into one entity graph with stable @ids
   (<site>/#business, <site>/#website): a Store with logo, image, areaServed Nigeria, currenciesAccepted
   NGN, the sameAs social links, and a WebSite node (name, alternateName, publisher -> #business) on the
   home page, so Google can show "J Solar World" as the site name. Product offers point their seller at
   #business.
2. Fix app/layout.tsx: remove openGraph.url (it made every page claim to be the home page), add a
   summary_large_image Twitter card, and read GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION into
   metadata.verification.
3. Add app/opengraph-image.tsx: a 1200x630 share card in the design system's navy and gold with the
   logo, the slogan and the main product types, so a WhatsApp or Facebook share of any page shows a
   picture. Check that product and blog pages still use their own photos.
4. Give SectionHeader an `as` prop and make the page title an <h1> on /products, category pages, cart
   and checkout.
5. Sitemap: only categories with products (lastModified = newest product), the new brand and size
   pages, and each product's photos as image entries. Categories with no products are noindex.
```

Status 2026-12-07: done (`lib/site.ts` `localBusiness`/`website`/`businessRef`, `app/opengraph-image.tsx`, `app/sitemap.ts`).

## 3. Category pages become price lists

```text
You are an e-commerce SEO strategist for the Nigerian market. Category pages must rank for
"<category> price in Nigeria" and answer the question without a click.
- Put the words people search into lib/seo/categories.ts: per category slug, the singular and plural
  search phrase, a two-sentence intro, a short "how to choose" guide and three or four FAQs. Write it
  for a Nigerian buyer on a phone: plain English, correct, hedged where products differ. State a
  warranty only where the owner gave one (About page). Use only facts from CLAUDE.md for the shop.
- Category page: <h1> "<Category> prices in Nigeria", a stats line built from the database (how many
  models, how many brands, lowest and highest price), the existing listing, then a full price list
  table (every product, linked, with size, brand, price and stock), a "price by size" table, links
  to each brand's section, the guide and the FAQ.
- FAQ answers that quote prices are computed from the database, never typed.
- Title: "<Category> Prices in Nigeria (<Month Year>)"; description with the count and the price range.
- JSON-LD: BreadcrumbList, CollectionPage with an ItemList of the products, FAQPage of the visible FAQ.
```

Status 2026-12-07: done (`lib/seo/categories.ts`, `lib/seo/answers.ts`, `components/price-list.tsx`).

## 4. Size pages for the searches people actually type

```text
Add /categories/[slug]/[size] (e.g. /categories/inverters/10kva, /categories/lithium-batteries/15kwh,
/categories/solar-street-lights/80w) for categories that have a size (inverters by kVA, lithium
batteries by kWh, street lights, panels by watts, stabilizers by kVA). Keep the size rules pure and
tested in lib/seo/sizes.ts. A size page exists only when at least two published products share that
size (otherwise 404 and not in the sitemap). It shows the products, a price table, the price range as
a sentence, size facts that are arithmetic, not opinion (an inverter's usual watts at 0.8 power
factor; a battery's rough hours at 300 W, 1,000 W and 2,000 W using the quote tool's own depth of
discharge and inverter efficiency), links to the neighbouring sizes, the category and the quote tool.
Title "<size> <product> Price in Nigeria (<Month Year>)". Link to size pages from the category's
price-by-size table and from each product page.
```

Status 2026-12-07: done; 27 size pages on that day (12 inverter, 10 lithium battery, 5 street light).

## 5. Brand pages

```text
Add /brands and /brands/[slug] ("Felicity prices in Nigeria"). A brand page lists the brand's products
grouped by category, each group with an anchor id, a one-line price range and the product cards, plus
FAQ answers computed from the database ("How much is a Felicity inverter in Nigeria?"). Do not write
claims about the brand itself (country, founding, quality): we have not verified them. A brand with
fewer than two products is noindex and left out of the sitemap; one with none is a 404. Link the brand
name on every product page and the brand list on the About page to these pages.
```

Status 2026-12-07: done; 12 brands indexed, 5 with one product kept noindex.

## 6. Product pages that answer the question

```text
Improve app/products/[slug]/page.tsx:
- Title "<name> Price in Nigeria" when priced (staff's seoTitle wins); description with the price, the
  stock state and up to three specs, built from data, under 160 characters.
- A "Questions about this product" block: how much (with the month), is it in stock and where to
  collect it, delivery outside Lagos, warranty (the product's own, else the owner's "up to N years"
  for its category, else nothing), installation (complete systems only). All from data.
- Related products: four from the same category, same size first, then same brand, then nearest price.
  Link to the size page when one exists and to the brand page.
- Product JSON-LD: @id, url, category, itemCondition New, additionalProperty for every spec shown,
  seller -> #business. Still no Product block without a price (Google calls that an error).
```

Status 2026-12-07: done.

## 7. Internal links everywhere

```text
Make every price list reachable in two clicks from any page: a "Shop" column in the footer with every
category that has products and an "All brands" link; a "Brands we sell" strip on the home page; brand
and size links on product pages; the About page's brand list linking to brand pages.
```

Status 2026-12-07: done. Blog posts can now link to pages of the site too: `[words](/path)` (internal
links only, `toInline` in `lib/blog.ts`).

## 8. Make the shop easy for AI assistants to read and quote (GEO)

```text
Add /llms.txt (llmstxt.org format): who the shop is, the verified facts (address, phones, hours,
registered business name, payment by bank transfer, delivery, returns, warranty), then links to
every category price list with its count and price range, the brands, the quote tool and the
policies. Add /llms-full.txt: every published product as one line with its price, category, brand,
main specs and stock. Both generated from the database and refreshed hourly. Keep robots.txt open to
AI crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended): the "*" rule already
allows them. Make sure the same facts read the same way everywhere (site, JSON-LD, llms.txt, the
Google Business Profile): AI answers trust what they see repeated.
```

Status 2026-12-07: done (`lib/seo/llms.ts`, `app/llms.txt`, `app/llms-full.txt`).

## 9. Tell Bing the moment something changes (IndexNow)

```text
ChatGPT search and Copilot answer from Bing's index. Add IndexNow: a key file in public/, a
lib/seo/indexnow.ts that posts changed URLs to api.indexnow.org only in production, called through
after() when staff save a product (the product, its category, its brand page) or publish a post,
and `pnpm seo:indexnow` to submit every URL in the live sitemap at once.
```

Status 2026-12-08: deployed, and all 250 sitemap URLs submitted and accepted (HTTP 200). The first
try, a minute after the deploy, got HTTP 403 before IndexNow had checked the key file; a retry a few
minutes later worked, so a 403 right after changing the key is not a fault.

## 10. Monthly: content that wins questions (run with the owner's team)

```text
You are a content strategist for a Nigerian solar retailer. Read lib/seo/categories.ts, the catalogue
(categories, brands, sizes with two or more products) and, if given, the latest Search Console
"Queries" export. Propose the next four blog posts, each aimed at one question people ask before
buying ("How many solar panels for a 5kVA inverter?", "Lithium or tubular battery: which lasts longer
in Nigeria?", "What can a 10kWh battery power overnight?", "Felicity or Yohako: how to choose").
For each: target query, title, summary, outline with ## headings, the products and price lists it
links to, and the facts the owner must confirm. Then write the first one in the blog editor's format
(plain text, blank line between paragraphs, "## " headings, "- " list items), no invented facts,
prices only as "see today's price list" links. Save drafts to docs/blog-drafts/.
```

Status 2026-12-07: four briefs and the first full draft in [docs/blog-drafts/](blog-drafts/README.md),
waiting for an engineer's check and a photo.

## 11. Monthly: fix what Search Console says is close

```text
Here is the Search Console Performance export (Queries and Pages, last 28 days). Find queries where
we rank between position 5 and 20 with impressions but few clicks. For each, find the page Google
shows, and improve that page for that query: title and description, the H1 or an H2, an FAQ answer,
an internal link from a stronger page. Find queries that have no matching page and say whether a size
page, a brand page, a guide or nothing should answer them. Report what you changed and what you
recommend, with the numbers.
```

Status: Search Console was set up on 2026-12-08. First run in early January 2027, once it holds about
four weeks of data.

---

## What a person has to do (Claude cannot do these from the code)

In order of impact. Each one is short; together they decide whether the work above pays off.

1. **Google Search Console** (search.google.com/search-console), with the account that will own the
   site: add a *Domain* property for `jsolarworld.com` and verify it with the DNS TXT record at the
   domain registrar (or put the HTML-tag code in `GOOGLE_SITE_VERIFICATION` on Vercel and redeploy).
   Submit `https://www.jsolarworld.com/sitemap.xml`. Use "URL inspection" -> "Request indexing" on the
   home page, `/products`, the inverter and lithium battery price lists and `/brands`.
   *Done 2026-12-08 (property verified, sitemap submitted).*
2. **Bing Webmaster Tools** (bing.com/webmasters): "Import from Google Search Console" (one click once
   step 1 is done). Then run `pnpm seo:indexnow` once from a machine with internet access.
   *Done 2026-12-08 (imported; IndexNow submitted the whole sitemap the same day).*
3. **Google Business Profile** for the shop, owned by the owner's Google account: name
   "J Solar World Energy", category "Solar energy equipment supplier" (plus "Battery store",
   "Electrical supply store"), the exact address used on the site, the pin on the shop itself, the
   phone 09044871185, hours (Mon–Sat 24 hours, Sunday closed), website link, photos of the shop front,
   the inside and stock, and products with prices. Google verifies by video or postcard. This is what
   puts the shop in the map results for "inverter shop Alaba" and "solar shop near me".
   *Set up 2026-12-08, and its links are on the site (`SITE.google` in `lib/site.ts`): the listing
   in the business JSON-LD (`sameAs`, `hasMap`, `geo`), the About page's map and "Review us on
   Google" link, and a review button in the order-completed email.* Still to fix in the profile:
   Google shows the address as "Alaba Rago Rd, Ojo, Lagos 102113"; edit it to read
   "F-Line 1424, Ojo Alaba International Market", as on the site, so the name, address and phone
   match everywhere.
4. **Reviews.** After every sale, send the customer the Business Profile's "Ask for reviews" link on
   WhatsApp. Real reviews are the strongest local ranking signal and what AI answers quote. Never buy
   or write them. Once there are real reviews on the site we can add review markup.
   *Started 2026-12-08: keep asking after every sale, not only the first few.*
5. **The owner's facts** (by voice call, read back): the shop's story and year it started, a landmark
   near F-Line 1424, the exact map pin, photos of the shop, which email is right
   (`Jsolarworld2@gmail.com` or the CAC one), and whether maintenance, repairs and replacement are
   offered. Then unhide the services in `/admin/bookings`: "solar installation in Lagos" is one of
   the best local searches and the pages are already built.
6. **Product content in `/admin/products`:** price the 40 unpriced products (a "Price on request" page
   cannot show in Google's product results), write a one-paragraph description for the 76 that have
   none, and fill the warranty field (only 10 have it). Three good sentences per product beat none.
   Check prices that look wrong now that they sit side by side in price lists: on 2026-12-07 the
   Felicity D2 100W street light was ₦2,800,000 while the D2 80W was ₦290,000. Give an "SEO title"
   to products whose names are too long or untidy for Google (21 on 2026-12-07, e.g. names starting
   with an emoji or reading "2pcs of 50kwh making it 100kwh..."): `pnpm seo:audit` lists them.
   *SEO titles done 2026-12-08 for all 21 (live audit: 0 errors, 0 warnings). Three of them, for
   products without a price, end "in Lagos, Nigeria": change that to "Price in Nigeria" once priced.*
7. **Links and listings** that point to `www.jsolarworld.com`, with the same name, address and phone
   every time: Facebook, Instagram, TikTok and X bios; the WhatsApp Business profile and catalogue;
   VConnect, Finelib, BusinessList.com.ng and similar Nigerian directories; ask Felicity, Yohako,
   Sako and Deye's Nigerian distributors to list the shop as a dealer with a link (dealer pages are
   the best links available to a shop like this); pitch "real Alaba prices this month" to
   NaijaTechGuide, Techpoint or Nairaland's solar threads.
8. **YouTube and TikTok:** the owner already films stock arriving. Short videos titled like the
   searches ("Felicity 10kVA inverter price in Alaba, December 2026"), with the product page link in
   the description. Google and AI answers both show YouTube results.
9. **Write the blog posts** from prompt 10: the editor is built, publishing needs one described photo
   and a summary.
10. **Watch, monthly:** Search Console Performance (queries, positions), Indexing (pages not indexed
    and why), Enhancements (Product, Breadcrumb); then run prompt 11.

## Measuring

Expect Google to index the new pages within two to six weeks of step 1, first impressions on
brand + model searches soon after, and movement on `<size> <product> price in Nigeria` over three to
six months as reviews and links arrive. Count success in Search Console clicks and in WhatsApp
enquiries that mention the website, not in one keyword's position.
