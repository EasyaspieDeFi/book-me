import {
  Bebas_Neue,
  Caveat,
  Instrument_Serif,
  Inter,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";

/**
 * Two faces, doing different jobs. The high-contrast serif carries the artist's
 * name and section labels — it is what stops the page reading like a form —
 * while Inter handles anything the client has to actually read or tap.
 *
 * next/font self-hosts and preloads, so there is no layout shift and no
 * request to Google at runtime.
 */

export const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

/**
 * The personality faces a page theme can select (see FONT_PAIRS in
 * lib/page/theme.ts).
 *
 * All four are `preload: false` on purpose. Preloading is per-document, not
 * per-theme, so leaving it on would push four extra font files into the
 * critical path of every page — including the ones that use none of them — and
 * this product's binding constraint is weight inside the Instagram in-app
 * browser. Without preload the browser fetches a face only when the CSS
 * actually references it, which is exactly one of these per page.
 */
export const grotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
  preload: false,
});

export const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  preload: false,
});

export const script = Caveat({
  subsets: ["latin"],
  variable: "--font-script",
  display: "swap",
  preload: false,
});

export const poster = Bebas_Neue({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-poster",
  display: "swap",
  preload: false,
});

/** Every face, for the <html> element. */
export const fontVariables = [display, sans, grotesk, mono, script, poster]
  .map((font) => font.variable)
  .join(" ");
