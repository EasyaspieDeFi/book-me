import { ImageResponse } from "next/og";
import { BRAND, BRAND_INK, BRAND_VIOLET, markDataUri } from "@/lib/brand";

/**
 * The product's own share card.
 *
 * This is what previews when an artist sends the signup link to another artist
 * — which, after the badge, is the second-biggest way this product travels. It
 * deliberately does not look like the per-artist card in app/[handle]: that one
 * leads with their photograph because the work is the pitch, and this one leads
 * with the mark because there is no work to show yet.
 */

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${BRAND.name} — ${BRAND.tagline}`;

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 88px",
          background: BRAND_INK,
          color: "#fafafc",
          // Satori has no default font stack; without this the card renders in
          // whatever it falls back to, which is not what ships anywhere else.
          fontFamily: "sans-serif",
        }}
      >
        {/* Stencil violet, held to the mark and one rule. On a 1200×630 card
            the accent is a signature, not a background. */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <img src={markDataUri({ size: 64, color: BRAND_VIOLET })} width={64} height={64} alt="" />
          <div style={{ fontSize: 40, letterSpacing: -1 }}>{BRAND.name}</div>
        </div>

        {/* Satori has no block layout: any element with more than one child
            needs an explicit display, and a <br /> counts as a child. Hence one
            flex column per line rather than line breaks. */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 84,
            lineHeight: 1.08,
            marginTop: 56,
            letterSpacing: -3,
          }}
        >
          <div>One link in your bio</div>
          <div>that takes bookings.</div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 30,
            marginTop: 36,
            color: "#a4a3b2",
            lineHeight: 1.4,
          }}
        >
          <div>Tattoo, hair and nails. Show your work, take a deposit,</div>
          <div>stop chasing people in DMs.</div>
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 56,
            height: 6,
            width: 132,
            background: BRAND_VIOLET,
            borderRadius: 3,
          }}
        />
      </div>
    ),
    size
  );
}
