import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { parseHandle } from "@/lib/handle";
import { track, utmFromSearchParams } from "@/lib/analytics/track";
import { parseContent } from "@/lib/page/content";
import { backgroundStyle, themeStyle } from "@/lib/page/theme";
import { PoweredBadge } from "@/components/brand/PoweredBadge";
import { PageHeader } from "@/components/page/PageHeader";
import { SectionView, type SectionData } from "@/components/page/sections";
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
    // `absolute` opts out of the root layout's "%s — book-me" template. A
    // client who taps an artist's link should see the artist's name in the tab
    // and nothing else; our name appears once, in the badge at the bottom.
    title: { absolute: page.displayName },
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

  const content = parseContent(page.contentJson);
  const { theme, header, sections } = content;

  const services = page.shop.services;
  const hasInstant = services.some((s) => s.bookingMode === "INSTANT");
  const cta = header.ctaLabel || (hasInstant ? "Book now" : "Request a booking");

  const data: SectionData = {
    theme,
    handle: `@${page.slug}`,
    services,
    portfolio: page.portfolioItems.map((item) => ({
      id: item.id,
      imageUrl: item.imageUrl,
      caption: item.caption,
    })),
  };

  return (
    // The theme is eight CSS variables on this wrapper. Every `bg-canvas` and
    // `text-muted` below repaints from them, so no component knows it is themed.
    <div style={themeStyle(theme)} className="min-h-dvh font-page-body">
      <div aria-hidden className="fixed inset-0 -z-10" style={backgroundStyle(theme)} />

      <main className="mx-auto min-h-dvh max-w-md pb-28">
        <PageHeader
          header={header}
          theme={theme}
          displayName={page.displayName}
          bio={page.bio}
          instagramHandle={page.instagramHandle}
          avatarUrl={page.avatarUrl}
          trade={page.shop.trade}
          fallbackCoverUrl={page.portfolioItems[0]?.imageUrl ?? null}
          ctaLabel={cta}
        />

        {sections.map((section) => (
          <SectionView key={section.id} section={section} data={data} />
        ))}

        <PoweredBadge />

        {services.length > 0 && <StickyBookBar label={cta} />}
      </main>
    </div>
  );
}
