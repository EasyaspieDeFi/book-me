import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { looksLikeHeic, processImage, processLogo } from "@/lib/media/process";
import { getMediaStore } from "@/lib/media/store";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

/**
 * Photo upload.
 *
 * A route handler, not a server action: server actions cap request bodies at
 * 1MB by default and a photo straight off a phone is 3-8MB.
 *
 * The bytes go through this process rather than straight to storage from the
 * browser, which is a deliberate trade. A presigned direct upload would keep
 * them off the server, but then whatever the phone produced is what gets
 * served — including HEIC that no browser can display, and EXIF containing the
 * GPS coordinates of an artist's home studio. Re-encoding requires the server
 * to hold the bytes; see lib/media/process.ts.
 */

export const maxDuration = 30;

const MAX_BYTES = 20 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const artist = await getArtist();
  if (!artist) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const ip = clientIp(request.headers);
  const limited = rateLimit({ key: limitKey("media-upload", ip), limit: 40, windowSeconds: 600 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: `Too many uploads. Try again in ${limited.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } }
    );
  }

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Bad upload." }, { status: 400 });

  const file = form.get("file");
  const requested = String(form.get("target") ?? "");
  const target = (["avatar", "cover", "background", "logo", "block"] as const)
    .find((t) => t === requested) ?? "portfolio";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file received." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That image is too large (20MB max)." }, { status: 413 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "That file is empty." }, { status: 400 });
  }

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return NextResponse.json({ error: "No page to add to." }, { status: 400 });

  const bytes = Buffer.from(await file.arrayBuffer());

  // A wordmark takes the PNG path, so it keeps its transparency; everything
  // else is re-encoded to the two JPEG derivatives.
  let processed: Awaited<ReturnType<typeof processImage>> | null = null;
  let logo: Buffer | null = null;
  try {
    if (target === "logo") logo = await processLogo(bytes);
    else processed = await processImage(bytes);
  } catch {
    // An HEIC that fails to decode is almost always a normal iPhone photo on a
    // server whose libheif lacks the HEVC decoder. Saying "not an image" there
    // is both wrong and unactionable, so name it and give them the setting.
    if (looksLikeHeic(bytes)) {
      return NextResponse.json(
        {
          error:
            "This server can't read iPhone HEIC photos yet. On your phone: Settings → Camera → Formats → Most Compatible, then retake or re-export as JPEG.",
        },
        { status: 415 }
      );
    }
    return NextResponse.json(
      { error: "That doesn't look like an image we can use." },
      { status: 415 }
    );
  }

  const store = getMediaStore();
  // Random, not sequential: keys are part of a public URL, and a guessable one
  // would let anyone enumerate a shop's photos.
  const id = randomBytes(12).toString("base64url");
  const base = `${page.id}/${id}`;

  try {
    if (logo) {
      const url = await store.put(`${base}-logo.png`, logo, "image/png");
      return NextResponse.json({ ok: true, target, url });
    }

    // Unreachable — processed is set whenever logo is not — but this is what
    // tells TypeScript so, and it beats a non-null assertion on every use.
    if (!processed) {
      return NextResponse.json({ error: "Couldn't read that image." }, { status: 415 });
    }

    if (target === "avatar") {
      const url = await store.put(`${base}-avatar.jpg`, processed.grid, "image/jpeg");
      await prisma.page.update({ where: { id: page.id }, data: { avatarUrl: url } });
      return NextResponse.json({ ok: true, target, url });
    }

    // Cover, background and block art belong to the page's design, which lives
    // in contentJson. The URL is returned rather than written here: the editor
    // holds a draft of that JSON, and a write from this route would be
    // overwritten by the next autosave a moment later.
    if (target === "cover" || target === "background" || target === "block") {
      const url = await store.put(`${base}-${target}.jpg`, processed.full, "image/jpeg");
      return NextResponse.json({ ok: true, target, url });
    }

    const gridUrl = await store.put(`${base}-grid.jpg`, processed.grid, "image/jpeg");
    const fullUrl = await store.put(`${base}-full.jpg`, processed.full, "image/jpeg");

    const last = await prisma.portfolioItem.findFirst({
      where: { pageId: page.id },
      orderBy: { sortnum: "desc" },
      select: { sortnum: true },
    });

    const item = await prisma.portfolioItem.create({
      data: {
        pageId: page.id,
        imageUrl: gridUrl,
        // Recorded rather than derived from gridUrl by string surgery: the two
        // keys only look related, and a store that returns signed or hashed
        // URLs would break the guess silently.
        fullUrl,
        sortnum: (last?.sortnum ?? -1) + 1,
      },
      select: { id: true, imageUrl: true, fullUrl: true, sortnum: true },
    });

    return NextResponse.json({ ok: true, target, item });
  } catch (err) {
    console.error("[upload] storage write failed", err);
    return NextResponse.json({ error: "Couldn't save that image. Try again." }, { status: 500 });
  }
}
