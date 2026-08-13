import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { BRAND, BRAND_VIOLET, markDataUri } from "@/lib/brand";
import { parseHandle } from "@/lib/handle";
import { tradeLabel } from "@/lib/trades";

/**
 * The share card. These links get pasted into DMs and stories — that IS the
 * growth loop — so the preview needs to look like a brand, not like a random
 * photo attachment.
 *
 * Layout is a portfolio photo on the left, identity on the right, so the card
 * still reads at the small size a DM preview renders it.
 */

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Booking page";

// `params` is a Promise here, exactly as it is in a page. Reading `.handle`
// off it directly silently yields "[object Promise]" and every card renders
// as the generic fallback.
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const slug = parseHandle(handle);

  const page = slug
    ? await prisma.page.findFirst({
        where: { slug, isPublished: true },
        select: {
          displayName: true,
          bio: true,
          portfolioItems: { orderBy: { sortnum: "asc" }, take: 1, select: { imageUrl: true } },
          shop: {
            select: {
              trade: true,
              services: {
                where: { isActive: true },
                select: { bookingMode: true },
              },
            },
          },
        },
      })
    : null;

  if (!page) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#0a0a0c",
            color: "#fafaf9",
            fontSize: 56,
            gap: 24,
          }}
        >
          <img src={markDataUri({ size: 56, color: BRAND_VIOLET })} width={56} height={56} alt="" />
          {BRAND.name}
        </div>
      ),
      size
    );
  }

  // Portfolio images are stored as site-relative paths, and Satori needs an
  // absolute URL to fetch them. Derive the origin from the request rather than
  // from APP_URL — an env var that is stale or points at another port makes
  // the photo silently vanish while the rest of the card still renders.
  const photo = page.portfolioItems[0]?.imageUrl;
  const h = await headers();
  const host = h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const base = host ? `${proto}://${host}` : (process.env.APP_URL ?? "");
  const photoUrl = photo?.startsWith("http") ? photo : photo ? `${base}${photo}` : null;

  const trade = tradeLabel(page.shop.trade);
  const bookable = page.shop.services.some((s) => s.bookingMode === "INSTANT");

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0a0a0c" }}>
        {/* A plain img, not next/image: this tree is rendered by Satori into a
            PNG, not by the browser. */}
        {photoUrl && (
          <img src={photoUrl} alt="" width={630} height={630} style={{ objectFit: "cover" }} />
        )}

        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "0 64px",
            color: "#fafaf9",
          }}
        >
          <div
            style={{
              fontSize: 22,
              letterSpacing: 4,
              textTransform: "uppercase",
              color: "#848481",
            }}
          >
            {trade}
          </div>

          <div style={{ fontSize: 76, lineHeight: 1.05, marginTop: 20, letterSpacing: -2 }}>
            {page.displayName}
          </div>

          {page.bio && (
            <div
              style={{
                fontSize: 26,
                lineHeight: 1.4,
                marginTop: 24,
                color: "#a3a3a0",
                // Keep the card from overflowing on a long bio.
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {page.bio}
            </div>
          )}

          <div
            style={{
              marginTop: 40,
              alignSelf: "flex-start",
              background: "#fafaf9",
              color: "#0a0a0c",
              borderRadius: 999,
              padding: "14px 32px",
              fontSize: 26,
            }}
          >
            {bookable ? "Book now" : "Request a booking"}
          </div>

          {/* Attribution, at the weight the badge on the page itself carries.
              This card is pasted into DMs by the artist's own clients — the
              mark travelling with it is the loop working, but the artist's
              name has to stay the loudest thing on the card. */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              marginTop: 44,
              fontSize: 20,
              color: "#6e6d7c",
            }}
          >
            <img src={markDataUri({ size: 22, color: "#6e6d7c" })} width={22} height={22} alt="" />
            {BRAND.name}
          </div>
        </div>
      </div>
    ),
    size
  );
}
