import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/db";
import { parseHandle } from "@/lib/handle";
import { resolveHost } from "@/lib/domains/resolve";
import { getAvailability } from "@/lib/booking/availability";
import { formatCents, formatDuration, formatServicePrice, resolveDepositCents } from "@/lib/money";
import { track } from "@/lib/analytics/track";
import { parseContent } from "@/lib/page/content";
import { backgroundStyle, themeStyle } from "@/lib/page/theme";
import { BookingForm } from "./BookingForm";

type Params = { handle: string; serviceId: string };

async function load(handleSegment: string, serviceId: string) {
  const slug = parseHandle(handleSegment);
  if (!slug) return null;

  const page = await prisma.page.findFirst({
    where: { slug, isPublished: true },
    select: {
      id: true,
      shopId: true,
      slug: true,
      displayName: true,
      avatarUrl: true,
      contentJson: true,
      portfolioItems: { orderBy: { sortnum: "asc" }, take: 1, select: { imageUrl: true } },
      shop: { select: { trade: true } },
    },
  });
  if (!page) return null;

  // Scoped by shopId so a service id from another shop can't be booked here.
  const service = await prisma.service.findFirst({
    where: { id: serviceId, shopId: page.shopId, isActive: true },
  });
  if (!service) return null;

  return { page, service };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { handle, serviceId } = await params;
  const found = await load(handle, serviceId);
  if (!found) return { title: "Not found" };
  return {
    // Absolute for the same reason as the page itself: this screen is the
    // artist's, and a third name in the tab title is noise.
    title: { absolute: `${found.service.name} — ${found.page.displayName}` },
    robots: { index: false, follow: true },
  };
}

export default async function BookServicePage({ params }: { params: Promise<Params> }) {
  const { handle, serviceId } = await params;
  const found = await load(handle, serviceId);
  if (!found) notFound();

  const { page, service } = found;

  await track({
    shopId: page.shopId,
    type: "BOOKING_STARTED",
    pageId: page.id,
    serviceId: service.id,
  });

  const { theme } = parseContent(page.contentJson);
  const isInstant = service.bookingMode === "INSTANT";

  // Only an instant-bookable service needs times up front; an inquiry gets
  // scheduled after the artist quotes it.
  const calendar = isInstant
    ? await prisma.bookingCalendar.findFirst({
        where: { shopId: page.shopId, isActive: true },
        select: { id: true },
      })
    : null;

  const availability = calendar
    ? await getAvailability({ calendarId: calendar.id, durationMinutes: service.durationMinutes })
    : null;

  const price = formatServicePrice(service);
  const deposit = resolveDepositCents(service);
  const cover = page.portfolioItems[0]?.imageUrl ?? null;

  // On the artist's own domain their page is the root, so "back" is "/". Going
  // to /@slug would work, but it would drop the client onto a second URL for
  // the same page mid-booking.
  const host = await resolveHost((await headers()).get("host"));
  const backHref = host?.slug === page.slug ? "/" : `/@${page.slug}`;

  return (
    // Carries the artist's theme, so moving from their page into booking does
    // not feel like leaving their site for a form.
    <div style={themeStyle(theme)} className="min-h-dvh font-page-body">
      <div aria-hidden className="fixed inset-0 -z-10" style={backgroundStyle(theme)} />

      <main className="mx-auto min-h-dvh max-w-md px-5 pt-6">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors duration-200 ease-out active:text-ink"
        >
          <span aria-hidden>←</span>
          {page.avatarUrl || cover ? (
            <Image
              src={page.avatarUrl ?? cover!}
              alt=""
              width={22}
              height={22}
              unoptimized
              className="size-[22px] rounded-full object-cover"
            />
          ) : null}
          {page.displayName}
        </Link>

        <header className="mt-6">
          <h1 className="font-page-display text-[30px] leading-tight tracking-tight">
            {service.name}
          </h1>

          <div className="tabular mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
            {price && (
              <span className="rounded-full bg-surface px-2.5 py-1 font-medium text-ink">
                {price}
              </span>
            )}
            <span className="rounded-full bg-surface px-2.5 py-1 text-muted">
              {isInstant ? formatDuration(service.durationMinutes) : "Time set after quote"}
            </span>
            {deposit !== null && deposit > 0 && (
              <span className="rounded-full bg-surface px-2.5 py-1 text-muted">
                {formatCents(deposit)} deposit
              </span>
            )}
          </div>

          {service.description && (
            <p className="mt-4 text-[15px] leading-relaxed text-muted">{service.description}</p>
          )}
        </header>

        <BookingForm
          pageSlug={page.slug}
          serviceId={service.id}
          mode={isInstant ? "INSTANT" : "INQUIRY"}
          slots={(availability?.slots ?? []).map((s) => s.startsAt.toISOString())}
          calendarTimezone={availability?.calendarTimezone ?? "UTC"}
          depositCents={deposit}
          theme={theme}
        />
      </main>
    </div>
  );
}
