import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { Archivo, Inter } from "next/font/google";
import { SITE } from "@/lib/site";
import { SiteChrome } from "@/components/site-chrome";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { WhatsAppButton } from "@/components/whatsapp-button";
import "./globals.css";

// Display face: headings, prices, buttons. See docs/DESIGN.md.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  display: "swap",
});

// Text face: body copy, spec tables, form fields.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: `${SITE.name} — ${SITE.slogan}`,
    template: `%s — ${SITE.shortName}`,
  },
  description:
    "Inverters, lithium batteries, solar panels, street lights and complete solar systems from Alaba International Market, Lagos, with delivery nationwide.",
  // No url here: a layout-level og:url made every page that sets no Open Graph of its own claim to be the home page.
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: "en_NG",
  },
  twitter: { card: "summary_large_image", site: SITE.socials.find((s) => s.name === "X")?.handle ?? undefined },
  // Search Console and Bing Webmaster Tools ownership, when verified by HTML tag rather than DNS (docs/SEO-PLAYBOOK.md).
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
  // The icon files are in public/ under the names the favicon generator gave them.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-NG"
      className={`${archivo.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SiteChrome
          header={<SiteHeader />}
          footer={<SiteFooter />}
          floating={
            <>
              <WhatsAppButton />
              {/* Visitor and speed metrics for the public site only; SiteChrome drops all of this under /admin. */}
              <Analytics />
              <SpeedInsights />
            </>
          }
        >
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}
