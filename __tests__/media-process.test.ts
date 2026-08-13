import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { FULL_MAX, GRID_SIZE, looksLikeHeic, processImage } from "@/lib/media/process";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 120, g: 80, b: 60 } } });

describe("processImage", () => {
  it("produces a square grid derivative at the documented size", async () => {
    const out = await processImage(await solid(4032, 3024).jpeg().toBuffer());
    const meta = await sharp(out.grid).metadata();
    expect(meta.width).toBe(GRID_SIZE);
    expect(meta.height).toBe(GRID_SIZE);
  });

  it("bounds the full derivative without enlarging a small source", async () => {
    const big = await sharp(
      (await processImage(await solid(4032, 3024).jpeg().toBuffer())).full
    ).metadata();
    expect(Math.max(big.width!, big.height!)).toBe(FULL_MAX);

    const small = await sharp((await processImage(await solid(300, 200).png().toBuffer())).full).metadata();
    expect(small.width).toBe(300);
    expect(small.height).toBe(200);
  });

  it("re-encodes to JPEG whatever went in", async () => {
    for (const input of [
      await solid(600, 600).png().toBuffer(),
      await solid(600, 600).webp().toBuffer(),
      await solid(600, 600).tiff().toBuffer(),
    ]) {
      const out = await processImage(input);
      expect((await sharp(out.grid).metadata()).format).toBe("jpeg");
      expect((await sharp(out.full).metadata()).format).toBe("jpeg");
    }
  });

  it("strips EXIF, so a home-studio location is never republished", async () => {
    const withExif = await solid(900, 900)
      .withExif({ IFD0: { Copyright: "phone", Software: "leaky" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const out = await processImage(withExif);
    expect((await sharp(out.grid).metadata()).exif).toBeUndefined();
    expect((await sharp(out.full).metadata()).exif).toBeUndefined();
  });

  it("shrinks a phone-sized photo substantially", async () => {
    // Noise rather than flat colour, or JPEG compresses the fixture to nothing
    // and the comparison proves nothing.
    const noisy = await sharp({
      create: { width: 4032, height: 3024, noise: { type: "gaussian", mean: 128, sigma: 40 }, channels: 3 },
    })
      .jpeg({ quality: 95 })
      .toBuffer();

    const out = await processImage(noisy);
    expect(out.grid.byteLength).toBeLessThan(noisy.byteLength / 4);
  });

  it("reports the source dimensions", async () => {
    const out = await processImage(await solid(1600, 900).jpeg().toBuffer());
    expect(out.width).toBe(1600);
    expect(out.height).toBe(900);
  });

  it("rejects bytes that are not an image", async () => {
    await expect(processImage(Buffer.from("definitely not an image"))).rejects.toThrow();
  });

  it("handles HEIF, the container iPhones shoot in", async () => {
    // NOTE: this build encodes HEIF only with AV1. Real iPhones use HEVC, and
    // whether that decodes depends on the libheif the deployed libvips was
    // built against. That case cannot be exercised here — it has to be checked
    // on the real server with a real iPhone photo. `looksLikeHeic` exists so
    // the failure is at least legible when it happens.
    const heif = await solid(1200, 900).heif({ compression: "av1", quality: 60 }).toBuffer();
    const out = await processImage(heif);
    expect((await sharp(out.grid).metadata()).format).toBe("jpeg");
  });
});

describe("looksLikeHeic", () => {
  function container(brand: string): Buffer {
    const buf = Buffer.alloc(16);
    buf.write("ftyp", 4, "ascii");
    buf.write(brand, 8, "ascii");
    return buf;
  }

  it("recognises the brands an iPhone writes", () => {
    for (const brand of ["heic", "heix", "hevc", "mif1", "msf1"]) {
      expect(looksLikeHeic(container(brand)), brand).toBe(true);
    }
  });

  it("does not mistake a JPEG or PNG for HEIC", async () => {
    expect(looksLikeHeic(await solid(50, 50).jpeg().toBuffer())).toBe(false);
    expect(looksLikeHeic(await solid(50, 50).png().toBuffer())).toBe(false);
  });

  it("ignores an mp4, which shares the ftyp box but is not an image", () => {
    expect(looksLikeHeic(container("isom"))).toBe(false);
  });

  it("does not fall over on tiny or empty input", () => {
    expect(looksLikeHeic(Buffer.alloc(0))).toBe(false);
    expect(looksLikeHeic(Buffer.from("hi"))).toBe(false);
  });
});
