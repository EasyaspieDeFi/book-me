import { ImageResponse } from "next/og";
import { BRAND_INK, BRAND_VIOLET, markDataUri } from "@/lib/brand";

/**
 * The home-screen icon.
 *
 * Worth having even though this is not a PWA: an artist who taps "Add to Home
 * Screen" on their own dashboard is the closest thing this product has to an
 * installed app, and iOS renders a screenshot of the page if this is missing.
 *
 * No rounded corners here — iOS masks the icon itself, and pre-rounding it
 * produces a visible double-radius.
 */

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: BRAND_VIOLET,
        }}
      >
        <img
          src={markDataUri({ size: 148, color: BRAND_INK, solid: true, tearColor: BRAND_VIOLET })}
          width={148}
          height={148}
          alt=""
        />
      </div>
    ),
    size
  );
}
