import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { appHostname } from "@/lib/domains/hostname";

/**
 * The landing page plus every published artist page.
 *
 * Only published ones: an unpublished page 404s, and listing it would both
 * waste crawl budget and leak that a handle is taken.
 *
 * Custom domains are deliberately absent. A purchased domain serves the same
 * page on a second host, and listing both here is how you ask Google to pick a
 * winner between them — the artist's own domain should win, which is a
 * canonical-URL question rather than a sitemap one.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = `https://${appHostname()}`;

  const pages = await prisma.page.findMany({
    where: { isPublished: true },
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    // A cap rather than the whole table: sitemaps are limited to 50k entries,
    // and this route should never become an unbounded query.
    take: 10_000,
  });

  return [
    { url: base, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    ...pages.map((page) => ({
      url: `${base}/@${page.slug}`,
      lastModified: page.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
