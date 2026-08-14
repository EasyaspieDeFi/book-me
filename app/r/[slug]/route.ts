import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { track } from "@/lib/analytics/track";

/**
 * The badge's destination — records the tap, then sends the visitor to the
 * landing page.
 *
 * A route rather than `/?from=<slug>` because the landing page is statically
 * prerendered, and reading searchParams there would make it render per request.
 * The growth loop's whole job is to be instant on a phone, so the measurement
 * hop happens here instead and the page it leads to stays static.
 *
 * The redirect is always absolute to APP_URL, never to the requesting host. On
 * a custom domain `/` belongs to the artist, so a relative redirect would land
 * the visitor back on the page they just came from rather than on ours.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;

  const base = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "");
  const home = NextResponse.redirect(`${base}/`);

  // Shape-check before the query: this path is public and takes an arbitrary
  // string, so junk should never reach Postgres.
  if (!/^[a-z0-9_-]{1,40}$/i.test(slug)) return home;

  const page = await prisma.page.findUnique({
    where: { slug: slug.toLowerCase() },
    select: { id: true, shopId: true },
  });
  // An unknown slug still goes home. Someone typing the URL by hand is not
  // worth a 404 on the one path whose job is to bring artists to us.
  if (!page) return home;

  await track({ shopId: page.shopId, type: "BADGE_TAP", pageId: page.id });

  return home;
}
