import { MARK_PATH, MARK_TEAR, MARK_VIEWBOX } from "@/lib/brand";

/**
 * The stub mark.
 *
 * Draws in `currentColor` by default, which is what lets the same component sit
 * on the product's violet chrome *and* inside the free-tier badge on a page
 * themed lime-on-black by its artist. Nothing here picks a colour.
 */
export function Mark({
  size = 20,
  solid = false,
  className,
}: {
  size?: number;
  solid?: boolean;
  className?: string;
}) {
  // The tear is a 1.5-unit dashed line on a 24-unit grid: below about 18px it
  // stops reading as a perforation and starts reading as dirt, so it is dropped
  // rather than scaled down.
  const tear = size >= 18;

  return (
    <svg
      width={size}
      height={size}
      viewBox={MARK_VIEWBOX}
      fill="none"
      aria-hidden
      className={className}
    >
      <path
        d={MARK_PATH}
        {...(solid
          ? { fill: "currentColor" }
          : { stroke: "currentColor", strokeWidth: 1.75, strokeLinejoin: "round" })}
      />
      {tear && (
        <path
          d={`M${MARK_TEAR.x} ${MARK_TEAR.y1}V${MARK_TEAR.y2}`}
          // On the solid mark the tear is a knockout, so it takes the ground
          // rather than the mark's colour. `--canvas` is a triplet and is
          // re-declared by every page theme, so this stays correct on an
          // artist's page as well as on product chrome.
          stroke={solid ? "rgb(var(--canvas))" : "currentColor"}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray="1.5 2.1"
        />
      )}
    </svg>
  );
}
