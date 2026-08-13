/**
 * The brand, as data.
 *
 * The identity has to render in four different engines — the browser (React
 * SVG), Satori (the OG cards and the favicon, which understands a *subset* of
 * SVG), an email client (inlined HTML, no external requests), and eventually a
 * print sticker for a shop mirror. Keeping the geometry and the words here as
 * plain values, rather than as a component, is what stops those four drifting
 * into four slightly different logos.
 *
 * See BRAND.md for the reasoning behind the mark, the palette and the voice.
 */

export const BRAND = {
  /** Always lowercase, always hyphenated. Never "BookMe", never "Book Me". */
  name: "book-me",
  /** The one-liner. Says what the product does to time, not what it is. */
  tagline: "It holds your place.",
  /**
   * How a handle is written, everywhere it is shown to an artist.
   *
   * Deliberately not derived from APP_URL: this is the *brand's* form of an
   * address, and it has to keep reading as `book.me/@name` in a screenshot
   * taken against localhost or a preview deployment.
   */
  handleHost: "book.me",
  /** `book.me/@` — the prefix an artist sees in front of the handle field. */
  handlePrefix: "book.me/@",
} as const;

/** The written form of a handle: `book.me/@lucyink`. */
export function handleLabel(slug: string): string {
  return `${BRAND.handlePrefix}${slug}`;
}

/**
 * Stencil violet, as a literal.
 *
 * `--accent` cannot be used for brand chrome on a public page: that variable is
 * overridden by the artist's own theme, which is the entire point of the theme
 * system. Anywhere the mark must read as *ours* rather than *theirs* — the
 * favicon, the product OG card, email — it takes this value directly.
 */
export const BRAND_VIOLET = "#9b87ff";
export const BRAND_INK = "#0c0c10";
export const BRAND_PAPER = "#fafafc";

// ---------------------------------------------------------------------------
// The mark
// ---------------------------------------------------------------------------

/**
 * The stub: a ticket with its tear line off-centre.
 *
 * Drawn on a 24×24 grid as one closed path so it survives as a silhouette at
 * favicon size, where the tear line is the first thing to disappear. The tear
 * sits at x=9 rather than at the centre because an off-centre split reads as a
 * torn ticket and a centred one reads as a folded card.
 *
 * The two numbers that were tuned by eye, against renders at 16/24/40/120px:
 *
 * - **Notch radius 1.75.** Deeper (2.2+) and the two bites meet in the middle,
 *   turning the silhouette into a bowtie. Shallower and they vanish below 24px,
 *   leaving a plain rounded rectangle — which is the one thing the mark cannot
 *   be, since it has to be findable in a tab strip full of them.
 * - **Body 20×15 with a 2.8 corner.** Squarer than a real ticket. A true
 *   ticket's proportions read as a pill once the corners are rounded enough to
 *   sit beside Inter.
 *
 * Winding is clockwise, so every convex corner is sweep-flag 1 and every
 * concave notch is sweep-flag 0. Keep it that way if you edit this.
 */
export const MARK_PATH =
  "M4.8 4.5H7.25a1.75 1.75 0 0 0 3.5 0H19.2a2.8 2.8 0 0 1 2.8 2.8V16.7a2.8 2.8 0 0 1-2.8 2.8H10.75a1.75 1.75 0 0 0-3.5 0H4.8a2.8 2.8 0 0 1-2.8-2.8V7.3a2.8 2.8 0 0 1 2.8-2.8Z";

/** The tear, as a separate stroke so callers can drop it at small sizes. */
export const MARK_TEAR = { x: 9, y1: 7.2, y2: 16.8 } as const;

export const MARK_VIEWBOX = "0 0 24 24";

/**
 * The mark as standalone SVG markup.
 *
 * Satori renders `<img src="data:image/svg+xml,…">` reliably but is picky about
 * inline SVG children, so the OG cards and the favicon go through this rather
 * than through the React component.
 */
export function markSvg({
  size = 24,
  color = BRAND_VIOLET,
  solid = false,
  /** Only meaningful when `solid` — the colour the tear is knocked out in. */
  tearColor = BRAND_INK,
  tear = true,
}: {
  size?: number;
  color?: string;
  solid?: boolean;
  tearColor?: string;
  tear?: boolean;
} = {}): string {
  // Stroke weight is expressed on the 24-unit grid, so the mark keeps the same
  // optical weight whether it is drawn at 16px or at 160px.
  const body = solid
    ? `<path d="${MARK_PATH}" fill="${color}"/>`
    : `<path d="${MARK_PATH}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linejoin="round"/>`;

  const tearMark = tear
    ? `<path d="M${MARK_TEAR.x} ${MARK_TEAR.y1}V${MARK_TEAR.y2}" stroke="${solid ? tearColor : color}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="1.5 2.1"/>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${MARK_VIEWBOX}">${body}${tearMark}</svg>`;
}

/** `markSvg` wrapped for use in `src` — encoded, not base64, so it stays small. */
export function markDataUri(options?: Parameters<typeof markSvg>[0]): string {
  return `data:image/svg+xml,${encodeURIComponent(markSvg(options))}`;
}
