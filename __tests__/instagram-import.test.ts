import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { planImport, runImport, type ImportPlan } from "@/lib/instagram/import";
import { MemoryStore } from "@/lib/media/store";
import type { InstagramMedia } from "@/lib/instagram/types";

function media(overrides: Partial<InstagramMedia> & { id: string }): InstagramMedia {
  return {
    mediaType: "IMAGE",
    mediaUrl: `https://scontent.cdninstagram.com/${overrides.id}.jpg`,
    thumbnailUrl: null,
    caption: null,
    timestamp: "2026-08-01T00:00:00+0000",
    ...overrides,
  };
}

describe("planImport", () => {
  it("plans every usable image, newest first", () => {
    const plan = planImport([media({ id: "a" }), media({ id: "b" })], new Set(), 10);

    expect(plan.items.map((i) => i.sourceInstagramId)).toEqual(["a", "b"]);
    expect(plan.items.map((i) => i.sortnum)).toEqual([0, 1]);
    expect(plan.skipped).toEqual([]);
  });

  it("skips media already imported, so re-running tops up instead of duplicating", () => {
    const plan = planImport([media({ id: "a" }), media({ id: "b" })], new Set(["a"]), 10);

    expect(plan.items.map((i) => i.sourceInstagramId)).toEqual(["b"]);
    expect(plan.skipped).toEqual([{ id: "a", reason: "already-imported" }]);
  });

  it("numbers sortnum by position in the import, not position in the feed", () => {
    // "a" is already imported, so "b" must still land at sortnum 0.
    const plan = planImport([media({ id: "a" }), media({ id: "b" })], new Set(["a"]), 10);
    expect(plan.items[0].sortnum).toBe(0);
  });

  it("takes the thumbnail for a video rather than the video file", () => {
    const plan = planImport(
      [
        media({
          id: "v",
          mediaType: "VIDEO",
          mediaUrl: "https://cdn/v.mp4",
          thumbnailUrl: "https://cdn/v.jpg",
        }),
      ],
      new Set(),
      10
    );

    expect(plan.items[0].downloadUrl).toBe("https://cdn/v.jpg");
  });

  it("skips a video with no thumbnail rather than downloading the video", () => {
    const plan = planImport(
      [media({ id: "v", mediaType: "VIDEO", mediaUrl: "https://cdn/v.mp4", thumbnailUrl: null })],
      new Set(),
      10
    );

    expect(plan.items).toEqual([]);
    expect(plan.skipped).toEqual([{ id: "v", reason: "no-image" }]);
  });

  it("skips carousels, which carry no usable image on the album itself", () => {
    const plan = planImport(
      [media({ id: "c", mediaType: "CAROUSEL_ALBUM", mediaUrl: null })],
      new Set(),
      10
    );

    expect(plan.items).toEqual([]);
    expect(plan.skipped).toEqual([{ id: "c", reason: "carousel" }]);
  });

  it("honours the limit, and spends it only on importable media", () => {
    const feed = [
      media({ id: "skip-me" }),
      media({ id: "carousel", mediaType: "CAROUSEL_ALBUM", mediaUrl: null }),
      media({ id: "a" }),
      media({ id: "b" }),
      media({ id: "c" }),
    ];

    const plan = planImport(feed, new Set(["skip-me"]), 2);

    expect(plan.items.map((i) => i.sourceInstagramId)).toEqual(["a", "b"]);
  });
});

describe("runImport", () => {
  async function jpeg(width = 1200, height = 900): Promise<Buffer> {
    return sharp({
      create: { width, height, channels: 3, background: { r: 120, g: 80, b: 60 } },
    })
      .jpeg()
      .toBuffer();
  }

  function planOf(ids: string[]): ImportPlan {
    return {
      items: ids.map((id, i) => ({
        sourceInstagramId: id,
        downloadUrl: `https://cdn/${id}.jpg`,
        caption: null,
        sortnum: i,
      })),
      skipped: [],
    };
  }

  it("stores a grid and a full derivative per photo and returns the grid URL", async () => {
    const store = new MemoryStore();
    const bytes = await jpeg();

    const result = await runImport({
      pageId: "page1",
      plan: planOf(["a"]),
      fetchBytes: async () => bytes,
      store,
    });

    expect(result.failures).toEqual([]);
    expect([...store.files.keys()].sort()).toEqual(["page1/a-full.jpg", "page1/a-grid.jpg"]);
    expect(result.imported[0].imageUrl).toBe("/memory/page1/a-grid.jpg");
  });

  it("crops the grid derivative square", async () => {
    const store = new MemoryStore();
    const bytes = await jpeg(1600, 400);

    await runImport({ pageId: "p", plan: planOf(["a"]), fetchBytes: async () => bytes, store });

    const meta = await sharp(store.files.get("p/a-grid.jpg")!.body).metadata();
    expect(meta.width).toBe(meta.height);
  });

  it("bounds the full derivative without enlarging a small source", async () => {
    const store = new MemoryStore();

    await runImport({
      pageId: "p",
      plan: planOf(["small"]),
      fetchBytes: async () => jpeg(300, 200),
      store,
    });

    const meta = await sharp(store.files.get("p/small-full.jpg")!.body).metadata();
    expect(meta.width).toBe(300);
    expect(meta.height).toBe(200);
  });

  it("re-encodes to JPEG, so a format browsers cannot display never reaches the page", async () => {
    const store = new MemoryStore();
    const png = await sharp({
      create: { width: 500, height: 500, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .png()
      .toBuffer();

    await runImport({ pageId: "p", plan: planOf(["a"]), fetchBytes: async () => png, store });

    const meta = await sharp(store.files.get("p/a-grid.jpg")!.body).metadata();
    expect(meta.format).toBe("jpeg");
  });

  it("drops EXIF, so an artist's home-studio GPS is never republished", async () => {
    const store = new MemoryStore();
    const withExif = await sharp({
      create: { width: 600, height: 600, channels: 3, background: { r: 10, g: 10, b: 10 } },
    })
      .withExif({ IFD0: { Copyright: "test", Software: "leaky-camera" } })
      .jpeg()
      .toBuffer();

    // Guard the guard: the fixture must actually carry EXIF.
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    await runImport({ pageId: "p", plan: planOf(["a"]), fetchBytes: async () => withExif, store });

    expect((await sharp(store.files.get("p/a-grid.jpg")!.body).metadata()).exif).toBeUndefined();
  });

  it("collects a failure without abandoning the rest of the import", async () => {
    const store = new MemoryStore();
    const good = await jpeg();
    const fetchBytes = vi.fn(async (url: string) => {
      if (url.includes("bad")) throw new Error("404");
      return good;
    });

    const result = await runImport({
      pageId: "p",
      plan: planOf(["a", "bad", "c"]),
      fetchBytes,
      store,
    });

    expect(result.imported.map((i) => i.sourceInstagramId)).toEqual(["a", "c"]);
    expect(result.failures).toEqual([{ sourceInstagramId: "bad", error: "404" }]);
  });

  it("treats undecodable bytes as a failure rather than storing them", async () => {
    const store = new MemoryStore();

    const result = await runImport({
      pageId: "p",
      plan: planOf(["a"]),
      fetchBytes: async () => Buffer.from("this is not an image"),
      store,
    });

    expect(result.imported).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(store.files.size).toBe(0);
  });
});
