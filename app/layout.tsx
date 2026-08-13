import type { Metadata, Viewport } from "next";
import { display, sans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "book-me",
  description: "Booking and deposits for tattoo artists and hair stylists.",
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
