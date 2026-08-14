import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { processImage } from "@/lib/media/process";
import { getMediaStore } from "@/lib/media/store";
import { fetchRemoteImage } from "@/lib/media/fetchRemote";
import { BlockedUrlError } from "@/lib/security/ssrf";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

/**
 * Add a portfolio photo by pasting a link to it.
 *
 * The URL is a courier, never a source: the bytes are downloaded, re-encoded
 * and re-hosted exactly as an upload is. Hotlinking would be less code and
 * would break — Instagram's CDN URLs are signed and expire within a day, so a
 * grid built from them would quietly empty itself. Re-encoding also strips EXIF
 * and normalises whatever format the far end served.
 *
 * The download is guarded; see lib/security/ssrf.ts for why that is the
 * interesting part of this route.
 */

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const artist = await getArtist();
  if (!artist) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  // Tighter than the upload limit. Each of these makes our server issue an
  // outbound request to an address of the caller's choosing, so it is also the
  // rate at which someone could sweep a network through us.
  const ip = clientIp(request.headers);
  const limited = rateLimit({ key: limitKey("media-from-url", ip), limit: 20, windowSeconds: 600 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: `Too many imports. Try again in ${limited.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const raw = typeof body?.url === "string" ? body.url : "";
  if (!raw.trim()) return NextResponse.json({ error: "Paste a link first." }, { status: 400 });

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return NextResponse.json({ error: "No page to add to." }, { status: 400 });

  let downloaded;
  try {
    downloaded = await fetchRemoteImage(raw);
  } catch (err) {
    // BlockedUrlError messages are written for the artist and say nothing about
    // our network. Anything else is summarised, deliberately: "connect
    // ECONNREFUSED 10.0.0.5:8080" is a port scan result, and handing it back
    // would turn this endpoint into the scanner it is meant to prevent.
    if (err instanceof BlockedUrlError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[from-url] download failed", err);
    return NextResponse.json({ error: "Couldn't fetch that link." }, { status: 400 });
  }

  let processed;
  try {
    processed = await processImage(downloaded.bytes);
  } catch {
    return NextResponse.json(
      { error: "That link is an image we can't read." },
      { status: 415 }
    );
  }

  const store = getMediaStore();
  const id = randomBytes(12).toString("base64url");
  const base = `${page.id}/${id}`;

  try {
    const imageUrl = await store.put(`${base}-grid.jpg`, processed.grid, "image/jpeg");
    const fullUrl = await store.put(`${base}-full.jpg`, processed.full, "image/jpeg");

    const last = await prisma.portfolioItem.findFirst({
      where: { pageId: page.id },
      orderBy: { sortnum: "desc" },
      select: { sortnum: true },
    });

    const item = await prisma.portfolioItem.create({
      data: {
        pageId: page.id,
        imageUrl,
        fullUrl,
        sortnum: (last?.sortnum ?? -1) + 1,
      },
      select: { id: true, imageUrl: true, fullUrl: true, sortnum: true },
    });

    return NextResponse.json({ ok: true, item });
  } catch (err) {
    console.error("[from-url] storage write failed", err);
    return NextResponse.json({ error: "Couldn't save that image. Try again." }, { status: 500 });
  }
}
