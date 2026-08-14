import sharp from "sharp";

/**
 * Turns an arbitrary downloaded image into the two derivatives the product
 * actually serves. Never store or serve the original bytes.
 *
 * Three reasons this exists:
 *  - Size. A phone photo is 3-8MB; the portfolio grid needs ~400px squares.
 *    The Instagram in-app browser is the binding constraint on this product,
 *    and serving originals into it would wreck load time.
 *  - Metadata. Re-encoding drops EXIF, which on a direct upload would
 *    otherwise publish the GPS coordinates of an artist's home studio.
 *  - Format. Re-encoding to JPEG means an upload path can accept HEIC or
 *    anything else sharp decodes without the browser ever seeing it.
 */

export const GRID_SIZE = 800; // 400px CSS at 2x
export const FULL_MAX = 1600;

export type ProcessedImage = {
  grid: Buffer; // square, cropped — the 3-up portfolio grid
  full: Buffer; // aspect preserved, bounded — detail view
  width: number; // of the source
  height: number;
};

/** Formats we will decode. Anything else is rejected rather than guessed at. */
const ALLOWED = new Set(["jpeg", "jpg", "png", "webp", "heif", "avif", "gif", "tiff"]);

/**
 * Whether these bytes are an HEIC/HEIF file, by container signature rather than
 * by asking a decoder.
 *
 * This matters because whether HEIC can actually be decoded depends on the
 * libheif the deployed libvips was built against — HEVC support is
 * patent-encumbered and routinely excluded. An iPhone shooting "High
 * Efficiency" produces HEVC-compressed HEIC, so on a server without that
 * decoder a perfectly normal photo fails. Detecting the container lets us say
 * so instead of returning a generic "not an image".
 *
 * Layout: bytes 4-8 are "ftyp", 8-12 are the brand.
 */
export function looksLikeHeic(input: Buffer): boolean {
  if (input.length < 12) return false;
  if (input.toString("ascii", 4, 8) !== "ftyp") return false;
  const brand = input.toString("ascii", 8, 12);
  return ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis"].includes(brand);
}

export const LOGO_MAX_WIDTH = 1200;
export const LOGO_MAX_HEIGHT = 600;

/**
 * A wordmark, as PNG.
 *
 * Separate from processImage because that path re-encodes to JPEG, and a JPEG
 * has no alpha — a white script logo would arrive with a white box welded
 * around it, which on the dark hero it is meant to sit on is the difference
 * between a brand and a sticker. Everything else processImage does for safety
 * still applies here: re-encoding through sharp is what drops the EXIF, and the
 * format allow-list is checked the same way.
 */
export async function processLogo(input: Buffer): Promise<Buffer> {
  const meta = await sharp(input, { failOn: "error" }).metadata();

  if (!meta.format || !ALLOWED.has(meta.format)) {
    throw new Error(`Unsupported image format: ${meta.format ?? "unknown"}`);
  }
  if (!meta.width || !meta.height) {
    throw new Error("Image has no readable dimensions");
  }

  return sharp(input, { failOn: "error" })
    .rotate()
    .resize(LOGO_MAX_WIDTH, LOGO_MAX_HEIGHT, { fit: "inside", withoutEnlargement: true })
    // A wordmark is flat colour over transparency, which is exactly what a
    // palette PNG is for: this lands a few KB where the same mark as full-depth
    // RGBA lands a few hundred.
    .png({ compressionLevel: 9, palette: true })
    .toBuffer();
}

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  // `failOn: "error"` rather than sharp's default so a truncated download is a
  // clear failure instead of a half-decoded image.
  const image = sharp(input, { failOn: "error" });
  const meta = await image.metadata();

  if (!meta.format || !ALLOWED.has(meta.format)) {
    throw new Error(`Unsupported image format: ${meta.format ?? "unknown"}`);
  }
  if (!meta.width || !meta.height) {
    throw new Error("Image has no readable dimensions");
  }

  // Each derivative re-reads the source buffer: a sharp pipeline cannot be
  // consumed twice.
  const grid = await sharp(input, { failOn: "error" })
    .rotate() // apply EXIF orientation before it is discarded
    .resize(GRID_SIZE, GRID_SIZE, { fit: "cover", position: "attention" })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  const full = await sharp(input, { failOn: "error" })
    .rotate()
    .resize(FULL_MAX, FULL_MAX, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  return { grid, full, width: meta.width, height: meta.height };
}
