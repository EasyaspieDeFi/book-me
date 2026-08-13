import { prisma } from "@/lib/db";
import type { MediaStore } from "@/lib/media/store";
import { importFromInstagram, type ImportResult } from "./import";
import type { FetchBytes, InstagramSource } from "./types";

/**
 * Import into a specific page: read what's already there, import the rest,
 * persist the results.
 */
export async function importPortfolio(params: {
  pageSlug: string;
  source: InstagramSource;
  store: MediaStore;
  limit?: number;
  fetchBytes?: FetchBytes;
}): Promise<ImportResult & { pageSlug: string }> {
  const { pageSlug, source, store, limit = 12 } = params;

  const page = await prisma.page.findUnique({
    where: { slug: pageSlug },
    include: { portfolioItems: { select: { sourceInstagramId: true, sortnum: true } } },
  });
  if (!page) throw new Error(`No page with slug "${pageSlug}"`);

  const existingSourceIds = new Set(
    page.portfolioItems
      .map((i) => i.sourceInstagramId)
      .filter((id): id is string => id !== null)
  );

  const result = await importFromInstagram({
    pageId: page.id,
    source,
    existingSourceIds,
    limit,
    store,
    ...(params.fetchBytes ? { fetchBytes: params.fetchBytes } : {}),
  });

  // Imported photos go after whatever is already on the page, so an import
  // never reorders a grid the artist has already arranged.
  const offset = page.portfolioItems.reduce((max, i) => Math.max(max, i.sortnum + 1), 0);

  if (result.imported.length > 0) {
    await prisma.portfolioItem.createMany({
      data: result.imported.map((item) => ({
        pageId: page.id,
        imageUrl: item.imageUrl,
        fullUrl: item.fullUrl,
        caption: item.caption,
        sortnum: offset + item.sortnum,
        sourceInstagramId: item.sourceInstagramId,
      })),
    });
  }

  return { ...result, pageSlug };
}
