import type { InstagramMedia, InstagramSource } from "./types";

/**
 * Instagram Graph API client (Instagram API with Instagram Login).
 *
 * Requires an Instagram Professional account, a Meta app, and App Review for
 * `instagram_business_basic` before it works for anyone but your own test
 * users. The old Basic Display API this replaces was shut down in Dec 2024.
 *
 * Nothing here runs unless a token is supplied, so the rest of the import
 * pipeline is testable while App Review is pending.
 */

const DEFAULT_VERSION = "v21.0";

type RawMedia = {
  id: string;
  media_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  caption?: string;
  timestamp?: string;
};

function normalise(raw: RawMedia): InstagramMedia {
  const type = raw.media_type === "VIDEO" || raw.media_type === "CAROUSEL_ALBUM" ? raw.media_type : "IMAGE";
  return {
    id: raw.id,
    mediaType: type,
    mediaUrl: raw.media_url ?? null,
    thumbnailUrl: raw.thumbnail_url ?? null,
    caption: raw.caption ?? null,
    timestamp: raw.timestamp ?? null,
  };
}

export class InstagramGraphSource implements InstagramSource {
  constructor(
    private readonly accessToken: string,
    private readonly version: string = process.env.INSTAGRAM_API_VERSION || DEFAULT_VERSION
  ) {}

  async listMedia(limit: number): Promise<InstagramMedia[]> {
    const url = new URL(`https://graph.instagram.com/${this.version}/me/media`);
    url.searchParams.set("fields", "id,caption,media_type,media_url,thumbnail_url,timestamp");
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("access_token", this.accessToken);

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      // The token is in the query string — never let it reach a log line.
      throw new Error(`Instagram media fetch failed: ${res.status} ${res.statusText}`);
    }

    const body = (await res.json()) as { data?: RawMedia[] };
    return (body.data ?? []).map(normalise);
  }
}

/** Reads the token from env, or null when the integration isn't configured. */
export function instagramSourceFromEnv(): InstagramSource | null {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  return token ? new InstagramGraphSource(token) : null;
}
