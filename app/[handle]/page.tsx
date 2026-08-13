import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { parseHandle } from "@/lib/handle";
import { track, utmFromSearchParams } from "@/lib/analytics/track";
import { PortfolioGrid } from "@/components/PortfolioGrid";
import { ServiceList } from "@/components/ServiceList";
import { StickyBookBar } from "@/components/StickyBookBar";

type Params = { handle: string };

/** Shared by the page and its metadata; Next dedupes the two calls per request. */
async function getPage(handleSegment: string) {
  const slug = parseHandle(handleSegment);
  if (!slug) return null;

  return prisma.page.findFirst({
    where: { slug, isPublished: true },
    include: {
      portfolioItems: { orderBy: { sortnum: "asc" } },
      shop: {
        include: {
          services: { where: { isActive: true }, orderBy: { sortnum: "asc" } },
        },
      },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { handle } = await params;
  const page = await getPage(handle);
  if (!page) return { title: "Not found" };

  return {
    title: page.displayName,
    description: page.bio ?? undefined,
    openGraph: {
      title: page.displayName,
      description: page.bio ?? undefined,
      images: page.portfolioItems[0] ? [page.portfolioItems[0].imageUrl] : undefined,
    },
  };
}

export default async function PublicPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const page = await getPage(handle);
  if (!page) notFound();

  // Reads headers now; the database write happens after the response streams.
  await track({
    shopId: page.shopId,
    type: "PAGE_VIEW",
    pageId: page.id,
    utm: utmFromSearchParams(await searchParams),
  });

  const services = page.shop.services;
  const hasInstant = services.some((s) => s.bookingMode === "INSTANT");

  return (
    // Bottom padding clears the sticky bar so the footer is never trapped under it.
    <main className="mx-auto min-h-dvh max-w-md pb-28">
      <header className="px-5 pt-12">
        <div className="flex items-center gap-4">
          {page.avatarUrl ? (
            <Image
              src={page.avatarUrl}
              alt=""
              width={72}
              height={72}
              className="size-[72px] rounded-full object-cover ring-1 ring-line"
            />
          ) : (
            <div
              aria-hidden
              className="flex size-[72px] items-center justify-center rounded-full bg-surface font-display text-[28px] ring-1 ring-line"
            >
              {page.displayName.charAt(0)}
            </div>
          )}

          <div className="min-w-0">
            <h1 className="truncate font-display text-[34px] leading-[1.05] tracking-tight">
              {page.displayName}
            </h1>
            {page.instagramHandle && (
              <a
                href={`https://instagram.com/${page.instagramHandle}`}
                className="mt-0.5 inline-block text-[13px] text-faint transition-colors duration-200 ease-out active:text-muted"
                rel="noopener noreferrer"
                target="_blank"
              >
                @{page.instagramHandle}
              </a>
            )}
          </div>
        </div>

        {page.bio && (
          <p className="mt-5 text-[15px] leading-relaxed text-muted">{page.bio}</p>
        )}

        {services.length > 0 && (
          <div className="mt-6 flex items-center gap-2.5">
            <a
              href="#services"
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
            >
              {hasInstant ? "Book now" : "Request a booking"}
            </a>
            {page.instagramHandle && (
              <a
                href={`https://instagram.com/${page.instagramHandle}`}
                rel="noopener noreferrer"
                target="_blank"
                className="flex h-11 items-center justify-center rounded-full border border-line px-5 text-[15px] font-medium transition-colors duration-200 ease-out active:border-muted"
              >
                Instagram
              </a>
            )}
          </div>
        )}
      </header>

      <PortfolioGrid items={page.portfolioItems} />

      <div className="px-5">
        <ServiceList services={services} handle={`@${page.slug}`} />
      </div>

      {/* Free-tier badge. This is the growth loop — artists find the product by
          tapping it on each other's pages — so it is deliberately not subtle. */}
      <footer className="mt-14 px-5 text-center">
        <Link
          href="/"
          className="text-[11px] uppercase tracking-eyebrow text-faint transition-colors duration-200 ease-out active:text-muted"
        >
          Booked with <span className="text-muted">book-me</span>
        </Link>
      </footer>

      {services.length > 0 && <StickyBookBar label={hasInstant ? "Book now" : "Request a booking"} />}
    </main>
  );
}
