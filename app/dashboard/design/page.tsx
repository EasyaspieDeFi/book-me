import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { parseContent } from "@/lib/page/content";
import { DesignerClient } from "./DesignerClient";

export const metadata: Metadata = {
  // Bare, not "Your page — book-me": the root layout appends the product name
  // via a title template, and spelling it out here renders it twice.
  title: "Your page",
  robots: { index: false, follow: false },
};

export default async function DesignPage() {
  const artist = await getArtist();
  if (!artist) redirect("/login");

  const [page, services] = await Promise.all([
    prisma.page.findFirst({
      where: { shopId: artist.shopId },
      include: { portfolioItems: { orderBy: { sortnum: "asc" } } },
    }),
    prisma.service.findMany({
      where: { shopId: artist.shopId, isActive: true },
      orderBy: { sortnum: "asc" },
    }),
  ]);

  if (!page) redirect("/dashboard");

  const shop = await prisma.shop.findUnique({
    where: { id: artist.shopId },
    select: { trade: true },
  });

  return (
    <main className="min-h-dvh">
      <header className="flex items-baseline justify-between gap-4 px-5 pb-3 pt-8 lg:px-6">
        <h1 className="font-display text-[32px] leading-tight tracking-tight">Your page</h1>
        <nav className="flex shrink-0 gap-4 text-[13px] text-muted">
          <Link href="/dashboard/domains" className="underline underline-offset-4">
            Domain
          </Link>
          <Link href="/dashboard/payments" className="underline underline-offset-4">
            Payments
          </Link>
          <Link href="/dashboard" className="underline underline-offset-4">
            Bookings
          </Link>
          <Link href="/dashboard/settings" className="underline underline-offset-4">
            Settings
          </Link>
        </nav>
      </header>

      <DesignerClient
        isPublished={page.isPublished}
        initial={{
          page: {
            slug: page.slug,
            displayName: page.displayName,
            bio: page.bio,
            avatarUrl: page.avatarUrl,
            instagramHandle: page.instagramHandle,
            trade: shop?.trade ?? "TATTOO",
          },
          content: parseContent(page.contentJson),
          services: services.map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            bookingMode: s.bookingMode,
            priceMode: s.priceMode,
            priceCents: s.priceCents,
            durationMinutes: s.durationMinutes,
            depositCents: s.depositCents,
            depositPercent: s.depositPercent,
          })),
          portfolio: page.portfolioItems.map((item) => ({
            id: item.id,
            imageUrl: item.imageUrl,
            fullUrl: item.fullUrl,
            caption: item.caption,
          })),
        }}
      />
    </main>
  );
}
