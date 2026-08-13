import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { parseHandle } from "@/lib/handle";
import { getAvailability } from "@/lib/booking/availability";
import { formatCents, formatDuration, formatServicePrice, resolveDepositCents } from "@/lib/money";
import { track } from "@/lib/analytics/track";
import { BookingForm } from "./BookingForm";

type Params = { handle: string; serviceId: string };

async function load(handleSegment: string, serviceId: string) {
  const slug = parseHandle(handleSegment);
  if (!slug) return null;

  const page = await prisma.page.findFirst({
    where: { slug, isPublished: true },
    select: { id: true, shopId: true, slug: true, displayName: true },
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
    title: `${found.service.name} — ${found.page.displayName}`,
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

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-24 pt-8">
      <Link
        href={`/@${page.slug}`}
        className="text-[13px] text-muted underline underline-offset-4"
      >
        ← {page.displayName}
      </Link>

      <header className="mt-6">
        <h1 className="font-display text-[30px] leading-tight tracking-tight">{service.name}</h1>

        <p className="tabular mt-2 text-[13.5px] text-faint">
          {[
            price,
            isInstant ? formatDuration(service.durationMinutes) : "Duration set after quote",
            deposit && deposit > 0 ? `${formatCents(deposit)} deposit` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>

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
      />
    </main>
  );
}
