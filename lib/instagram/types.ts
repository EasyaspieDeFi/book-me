/** One item from the Instagram Graph API `me/media` edge. */
export type InstagramMedia = {
  id: string;
  mediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  /** Expires within ~a day. Never persist this — re-host the bytes instead. */
  mediaUrl: string | null;
  /** Present for VIDEO; the still we import in place of the video. */
  thumbnailUrl: string | null;
  caption: string | null;
  timestamp: string | null;
};

/** Where media comes from. Faked in tests; the real one calls Meta. */
export interface InstagramSource {
  listMedia(limit: number): Promise<InstagramMedia[]>;
}

/** Downloads bytes for a media URL. Injected so tests never hit the network. */
export type FetchBytes = (url: string) => Promise<Buffer>;
