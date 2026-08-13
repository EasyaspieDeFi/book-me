import type { Metadata, Viewport } from "next";
import { display, sans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  // Without this, Next resolves Open Graph image URLs against localhost, so a
  // link shared into a DM previews a broken image. Comes from APP_URL for the
  // same reason magic links do — never from the request host.
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: "book-me",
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
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
