import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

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

/**
 * Cloudflare R2, via its S3-compatible API.
 *
 * R2 rather than S3 because every page view from an Instagram bio serves a grid
 * of these and R2 charges nothing for egress.
 *
 * Objects are served from a public bucket URL (R2_PUBLIC_URL), not through the
 * app — the whole point is that image bytes never touch the Node process on the
 * way out.
 */
export class R2Store implements MediaStore {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly publicUrl: string
  ) {}

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // Derivatives are immutable: a new upload writes a new key, so these
        // can be cached indefinitely.
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
    return `${this.publicUrl.replace(/\/+$/, "")}/${key}`;
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/**
 * The store this deployment uses: R2 when it is configured, local disk
 * otherwise. Nothing above this line knows which one it got.
 */
export function getMediaStore(): MediaStore {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } =
    process.env;

  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET && R2_PUBLIC_URL) {
    const client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
    return new R2Store(client, R2_BUCKET, R2_PUBLIC_URL);
  }

  return new LocalDiskStore();
}

/** Whether uploads will survive a redeploy. False means LocalDiskStore. */
export function mediaStoreIsDurable(): boolean {
  return Boolean(process.env.R2_BUCKET && process.env.R2_PUBLIC_URL);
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
