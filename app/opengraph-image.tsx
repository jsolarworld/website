import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

/**
 * The share card for every page that has no picture of its own (home, category, size, brand and
 * legal pages): what WhatsApp, Facebook and X show when someone pastes a link. Product and blog pages
 * set their own photo. Navy chassis, gold rule, the logo on its masthead blue (docs/DESIGN.md).
 */

export const alt = `${SITE.name}: inverters, lithium batteries, solar panels and complete solar systems in Alaba, Lagos`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const NAVY = "#032f7f";
const MASTHEAD = "#bfd7fe";
const GOLD = "#fcd012";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/j-solar-world-logo-transparent.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: NAVY }}>
        <div style={{ width: 430, height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: MASTHEAD }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain <img> only */}
          <img src={logoSrc} width={370} height={179} alt="" />
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 64px", color: "white" }}>
          <div style={{ fontSize: 26, letterSpacing: 4, textTransform: "uppercase", color: GOLD }}>{SITE.slogan}</div>
          <div style={{ marginTop: 22, fontSize: 64, fontWeight: 800, lineHeight: 1.05 }}>Solar power that stays on</div>
          <div style={{ marginTop: 28, width: 120, height: 8, background: GOLD }} />
          <div style={{ marginTop: 28, fontSize: 30, lineHeight: 1.35, color: "#dbe7fb" }}>
            Inverters, lithium batteries, solar panels and street lights at current prices.
          </div>
          <div style={{ marginTop: 26, fontSize: 24, color: "#aac4ee" }}>Alaba International Market, Lagos · Delivery to all 36 states</div>
          <div style={{ marginTop: 10, fontSize: 24, color: GOLD }}>{new URL(SITE.url).host}</div>
        </div>
      </div>
    ),
    size,
  );
}
