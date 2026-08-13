import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import { BRAND } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  // Without this, Next resolves Open Graph image URLs against localhost, so a
  // link shared into a DM previews a broken image. Comes from APP_URL for the
  // same reason magic links do — never from the request host.
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  // The template is what keeps the name on the end of every tab title without
  // each page having to remember it — and an artist's *public* page overrides
  // `title` outright, because that tab belongs to them, not to us.
  title: { default: BRAND.name, template: `%s — ${BRAND.name}` },
  applicationName: BRAND.name,
  description: "Booking and deposits for tattoo artists, hair stylists and nail techs.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Instagram's in-app browser is the primary viewport; don't block pinch-zoom.
  maximumScale: 5,
  themeColor: "#0a0a0c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
