import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { parseHandle } from "@/lib/handle";
import { resolveHost } from "@/lib/domains/resolve";
import { track, utmFromSearchParams } from "@/lib/analytics/track";
import { parseContent } from "@/lib/page/content";
import { PublicPageView } from "@/components/page/PublicPageView";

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

  // The proxy rewrote lucyink.com/ to this route; asking who the host belongs
  // to is how the links below learn to drop the handle. Checked against THIS
  // page's slug so a mismatched host cannot shorten links to a page it does not
  // own — the resolution is cached, so this is a map lookup on the hot path.
  const host = await resolveHost((await headers()).get("host"));
  const onOwnDomain = host?.slug === page.slug;

  // Reads headers now; the database write happens after the response streams.
  await track({
    shopId: page.shopId,
    type: "PAGE_VIEW",
    pageId: page.id,
    utm: utmFromSearchParams(await searchParams),
  });

  // Composition lives in PublicPageView so the design editor's preview renders
  // the real page rather than a mock-up of it. This route's only jobs are to
  // load, record the visit, and hand over.
  return (
    <PublicPageView
      basePath={onOwnDomain ? "" : undefined}
      data={{
        page: {
          slug: page.slug,
          displayName: page.displayName,
          bio: page.bio,
          avatarUrl: page.avatarUrl,
          instagramHandle: page.instagramHandle,
          trade: page.shop.trade,
        },
        content: parseContent(page.contentJson),
        services: page.shop.services,
        portfolio: page.portfolioItems.map((item) => ({
          id: item.id,
          imageUrl: item.imageUrl,
          fullUrl: item.fullUrl,
          caption: item.caption,
        })),
      }}
    />
  );
}
