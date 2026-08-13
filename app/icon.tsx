import { ImageResponse } from "next/og";
import { BRAND_INK, BRAND_VIOLET, markDataUri } from "@/lib/brand";

/**
 * The favicon.
 *
 * Generated rather than committed as a .ico so it cannot drift from the mark in
 * lib/brand.ts. At 32px the tear line is kept — it is what stops the icon
 * reading as a plain rounded rectangle in a tab strip full of them — but the
 * stroke weight comes from the shared geometry, so it stays consistent with
 * every other place the mark appears.
 */

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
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
          borderRadius: 7,
        }}
      >
        {/* Nearly full-bleed. The mark's body is 20×15 of its 24-unit box, so
            drawing it at 24 in a 32 tile leaves it floating with the notches
            at sub-2px — below where they read. Solid rather than outline for
            the same reason: a 1.75-unit stroke is sub-pixel here. */}
        <img
          src={markDataUri({ size: 31, color: BRAND_INK, solid: true, tearColor: BRAND_VIOLET })}
          width={31}
          height={31}
          alt=""
        />
      </div>
    ),
    size
  );
}
