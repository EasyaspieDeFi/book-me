import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

/**
 * Where image bytes live.
 *
 * Instagram's Graph API hands back media URLs that expire within about a day,
 * so imported photos must be re-hosted — the source URL can never be what we
 * put in PortfolioItem.imageUrl.
 *
 * The interface exists so the local-disk implementation below can be swapped
 * for R2 without touching the import pipeline. R2 is the intended production
 * backend: zero egress fees, and every page view from an Instagram bio serves
 * a grid of these.
 */
export interface MediaStore {
  /** Stores bytes under `key` and returns the URL to serve them from. */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
  delete(key: string): Promise<void>;
}

/**
 * Dev-only. Writes into public/, so files are served by Next as static assets
 * and do NOT survive a server rebuild or redeploy. Do not ship this.
 */
export class LocalDiskStore implements MediaStore {
  constructor(
    private readonly publicDir = path.join(process.cwd(), "public"),
    private readonly prefix = "media"
  ) {}

  private resolve(key: string): string {
    const full = path.join(this.publicDir, this.prefix, key);
    const root = path.join(this.publicDir, this.prefix);
    // A key is built from remote data, so refuse anything that escapes the
    // media directory rather than trusting the caller to have sanitised it.
    if (!full.startsWith(root + path.sep)) {
      throw new Error(`Refusing to write outside the media directory: ${key}`);
    }
    return full;
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<string> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
    return `/${this.prefix}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await unlink(this.resolve(key)).catch(() => {
      // Already gone is the desired end state.
    });
  }
}

/** In-memory store for tests — no filesystem, inspectable. */
export class MemoryStore implements MediaStore {
  readonly files = new Map<string, { body: Buffer; contentType: string }>();

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    this.files.set(key, { body, contentType });
    return `/memory/${key}`;
  }

  async delete(key: string): Promise<void> {
    this.files.delete(key);
  }
}
