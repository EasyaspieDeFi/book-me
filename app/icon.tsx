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
        {/* Solid, not outline: a 1.75-unit stroke on a 24 grid is sub-pixel at
            this size and would render as grey mush. */}
        <img
          src={markDataUri({ size: 24, color: BRAND_INK, solid: true, tearColor: BRAND_VIOLET })}
          width={24}
          height={24}
          alt=""
        />
      </div>
    ),
    size
  );
}
