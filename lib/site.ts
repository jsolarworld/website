export const SITE = {
  name: "J Solar World Energy",
  shortName: "J Solar World",
  slogan: "Reliable & Trusted Solar Energy Solutions",
  // The www address is the main one (bought 2026-10-14); jsolarworld.com without www forwards to it.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.jsolarworld.com",
  phones: ["09044871185", "08100362453"],
  whatsapp: "2349044871185",
  email: "Jsolarworld2@gmail.com",
  address: "F-Line 1424, Ojo Alaba International Market, Lagos State",
  hours: "Mon–Sat, 24 hours. Closed Sunday.",
  // The owner's accounts, sent on WhatsApp on 2026-10-14, with the share-tracking bits taken off his links.
  socials: [
    { name: "TikTok", handle: "@j.solar.world", url: "https://www.tiktok.com/@j.solar.world" },
    { name: "Facebook", handle: null, url: "https://www.facebook.com/profile.php?id=61579256637841" },
    { name: "X", handle: "@jsolarworld", url: "https://x.com/jsolarworld" },
    { name: "Instagram", handle: "@jsolar_world2", url: "https://www.instagram.com/jsolar_world2/" },
  ],
  // The shop's Google Business Profile (set up 2026-12-08): its Maps id (CID, the stable form of the owner's
  // maps.app.goo.gl link), the profile's "Ask for reviews" link, and the pin the owner placed on the shop.
  google: {
    cid: "15411644640999034516",
    reviewUrl: "https://g.page/r/CZTOTIclKeHVEAI/review",
    lat: 6.4634767,
    lng: 3.1931443,
  },
} as const;

/** The owner's longest warranty per product type (his questionnaire answers): the About page, llms.txt and the category FAQs. */
export const WARRANTY = [
  { label: "Solar panels", value: "up to 25 years" },
  { label: "Lithium batteries", value: "up to 5 years" },
  { label: "Solar street lights", value: "up to 5 years" },
  { label: "Inverters", value: "up to 2 years" },
  { label: "Tubular batteries", value: "up to 2 years" },
];

export function whatsappLink(text: string) {
  return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`;
}

export function telLink(phone: string) {
  return `tel:+234${phone.replace(/^0/, "")}`;
}

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });
export const formatNaira = (n: number) => naira.format(n);

/** Escape "<" so JSON-LD can't close the script tag. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\u003c");

/** The shop's own Google Maps listing (pin, directions, reviews), and the same listing as an embeddable map. */
export const mapsLink = `https://maps.google.com/?cid=${SITE.google.cid}`;
export const mapEmbedUrl = `https://maps.google.com/maps?cid=${SITE.google.cid}&output=embed`;

/** Stable ids, so every page's structured data points at the same shop and site (an entity graph). */
export const BUSINESS_ID = `${SITE.url}/#business`;
export const WEBSITE_ID = `${SITE.url}/#website`;
const LOGO_URL = `${SITE.url}/j-solar-world-logo.png`;

/** The shop as a Store (a LocalBusiness), on the home and About pages; product offers name it as the seller by its @id. */
export const localBusiness = {
  "@context": "https://schema.org",
  "@type": "Store",
  "@id": BUSINESS_ID,
  name: SITE.name,
  alternateName: SITE.shortName,
  url: SITE.url,
  logo: LOGO_URL,
  image: LOGO_URL,
  telephone: `+234${SITE.phones[0].slice(1)}`,
  email: SITE.email,
  slogan: SITE.slogan,
  // Tells search engines these profiles, and the Google Business Profile, belong to the business on this site.
  sameAs: [...SITE.socials.map((s) => s.url), mapsLink],
  hasMap: mapsLink,
  geo: { "@type": "GeoCoordinates", latitude: SITE.google.lat, longitude: SITE.google.lng },
  address: {
    "@type": "PostalAddress",
    streetAddress: "F-Line 1424, Ojo Alaba International Market",
    addressLocality: "Ojo",
    addressRegion: "Lagos",
    addressCountry: "NG",
  },
  openingHoursSpecification: {
    "@type": "OpeningHoursSpecification",
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    opens: "00:00",
    closes: "23:59",
  },
  // Delivery to all 36 states and payment by bank transfer are the owner's verified answers (CLAUDE.md).
  areaServed: { "@type": "Country", name: "Nigeria" },
  currenciesAccepted: "NGN",
  paymentAccepted: "Bank transfer",
  knowsAbout: ["Solar inverters", "Lithium batteries", "Solar panels", "Solar street lights", "Solar water pumps", "Solar system installation"],
};

/** The site itself, on the home page: lets Google show "J Solar World" as the site's name in results. */
export const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": WEBSITE_ID,
  url: SITE.url,
  name: SITE.shortName,
  alternateName: [SITE.name, "jsolarworld.com"],
  inLanguage: "en-NG",
  publisher: { "@id": BUSINESS_ID },
};

/** How other structured data names the shop (a product's seller, a post's publisher). */
export const businessRef = { "@type": "Store", "@id": BUSINESS_ID, name: SITE.name } as const;
