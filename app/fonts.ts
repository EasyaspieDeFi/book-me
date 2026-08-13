import { Instrument_Serif, Inter } from "next/font/google";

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
