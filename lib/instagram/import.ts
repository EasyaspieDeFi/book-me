import { processImage } from "@/lib/media/process";
import type { MediaStore } from "@/lib/media/store";
import type { FetchBytes, InstagramMedia, InstagramSource } from "./types";

/**
 * Instagram -> portfolio import.
 *
 * Split deliberately: `planImport` is pure (what should be imported) and
 * `runImport` does the IO (fetch, resize, store). The interesting rules —
 * dedupe, which media types are usable, ordering — are all in the pure half.
 */

export type PlannedItem = {
  sourceInstagramId: string;
  /** The image to download. For a VIDEO this is its still, not the video. */
  downloadUrl: string;
  caption: string | null;
  sortnum: number;
};

export type ImportPlan = {
  items: PlannedItem[];
  skipped: { id: string; reason: "already-imported" | "carousel" | "no-image" }[];
};

/**
 * Decides what to import.
 *
 * - Already-imported media is skipped via PortfolioItem.sourceInstagramId, so
 *   re-running tops the grid up instead of duplicating it.
 * - CAROUSEL_ALBUM is skipped: the album itself carries no usable image and
 *   its children need a separate /children request per post. Artists post
 *   carousels constantly, so this is worth adding — it just isn't free.
 * - VIDEO contributes its thumbnail; a reel still is better than a gap.
 */
export function planImport(
  media: InstagramMedia[],
  existingSourceIds: Set<string>,
  limit: number
): ImportPlan {
  const items: PlannedItem[] = [];
  const skipped: ImportPlan["skipped"] = [];

  for (const m of media) {
    if (items.length >= limit) break;

    if (existingSourceIds.has(m.id)) {
      skipped.push({ id: m.id, reason: "already-imported" });
      continue;
    }
    if (m.mediaType === "CAROUSEL_ALBUM") {
      skipped.push({ id: m.id, reason: "carousel" });
      continue;
    }

    const downloadUrl = m.mediaType === "VIDEO" ? m.thumbnailUrl : m.mediaUrl;
    if (!downloadUrl) {
      skipped.push({ id: m.id, reason: "no-image" });
      continue;
    }

    items.push({
      sourceInstagramId: m.id,
      downloadUrl,
      caption: m.caption,
      // Instagram returns newest first, and that is the order artists want.
      sortnum: items.length,
    });
  }

  return { items, skipped };
}

export type ImportedItem = {
  sourceInstagramId: string;
  imageUrl: string;
  fullUrl: string;
  caption: string | null;
  sortnum: number;
};

export type ImportFailure = { sourceInstagramId: string; error: string };

export type ImportResult = {
  imported: ImportedItem[];
  failures: ImportFailure[];
  skipped: ImportPlan["skipped"];
};

/**
 * Executes a plan: download, resize, store. One bad photo must not abandon
 * the rest of an import, so failures are collected rather than thrown.
 */
export async function runImport(params: {
  pageId: string;
  plan: ImportPlan;
  fetchBytes: FetchBytes;
  store: MediaStore;
}): Promise<ImportResult> {
  const { pageId, plan, fetchBytes, store } = params;
  const imported: ImportedItem[] = [];
  const failures: ImportFailure[] = [];

  for (const item of plan.items) {
    try {
      const original = await fetchBytes(item.downloadUrl);
      const { grid, full } = await processImage(original);

      const base = `${pageId}/${item.sourceInstagramId}`;
      const gridUrl = await store.put(`${base}-grid.jpg`, grid, "image/jpeg");
      const fullUrl = await store.put(`${base}-full.jpg`, full, "image/jpeg");

      imported.push({
        sourceInstagramId: item.sourceInstagramId,
        imageUrl: gridUrl,
        fullUrl,
        caption: item.caption,
        sortnum: item.sortnum,
      });
    } catch (err) {
      failures.push({
        sourceInstagramId: item.sourceInstagramId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { imported, failures, skipped: plan.skipped };
}

/** Downloads image bytes, refusing anything that isn't an image or is oversized. */
export const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

export const fetchImageBytes: FetchBytes = async (url) => {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);

  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) {
    throw new Error(`Expected an image, got ${type || "no content-type"}`);
  }

  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_DOWNLOAD_BYTES) {
    throw new Error(`Image too large: ${length} bytes`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  // Content-Length is a hint, not a guarantee — check the real size too.
  if (buf.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error(`Image too large: ${buf.byteLength} bytes`);
  }
  return buf;
};

/** Convenience wrapper: list from a source, plan against what exists, run it. */
export async function importFromInstagram(params: {
  pageId: string;
  source: InstagramSource;
  existingSourceIds: Set<string>;
  limit: number;
  store: MediaStore;
  fetchBytes?: FetchBytes;
}): Promise<ImportResult> {
  const { pageId, source, existingSourceIds, limit, store } = params;
  // Over-fetch so already-imported and carousel posts don't eat the budget.
  const media = await source.listMedia(Math.min(limit * 3, 50));
  const plan = planImport(media, existingSourceIds, limit);
  return runImport({ pageId, plan, fetchBytes: params.fetchBytes ?? fetchImageBytes, store });
}
