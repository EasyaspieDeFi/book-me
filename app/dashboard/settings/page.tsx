import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { mediaStoreIsDurable } from "@/lib/media/store";
import { HoursEditor, PageSettings, PasswordSettings, ServiceEditor } from "./SettingsClient";
import { PortfolioEditor } from "./PortfolioEditor";

export const metadata: Metadata = {
  title: "Settings",
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const artist = await getArtist();
  if (!artist) redirect("/login");

  const [page, services, calendar, account] = await Promise.all([
    prisma.page.findFirst({
      where: { shopId: artist.shopId },
      select: {
        displayName: true,
        bio: true,
        instagramHandle: true,
        isPublished: true,
        slug: true,
        avatarUrl: true,
        portfolioItems: { orderBy: { sortnum: "asc" }, select: { id: true, imageUrl: true } },
      },
    }),
    prisma.service.findMany({
      where: { shopId: artist.shopId },
      orderBy: { sortnum: "asc" },
    }),
    prisma.bookingCalendar.findFirst({
      where: { shopId: artist.shopId },
      include: {
        availabilityRules: { orderBy: { weekday: "asc" } },
        exceptions: { where: { isBlocked: true }, orderBy: { date: "asc" } },
      },
    }),
    // Whether one is set, never the hash itself — it has no business being
    // serialised into the page payload.
    prisma.user.findUnique({
      where: { id: artist.userId },
      select: { passwordHash: true },
    }),
  ]);

  if (!page) redirect("/dashboard");

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-[32px] leading-tight tracking-tight">Settings</h1>
        <nav className="flex shrink-0 gap-4 text-[13px] text-muted">
          <Link href="/dashboard/domains" className="underline underline-offset-4">
            Domain
          </Link>
          <Link href="/dashboard/design" className="underline underline-offset-4">
            Your page
          </Link>
          <Link href="/dashboard" className="underline underline-offset-4">
            Bookings
          </Link>
        </nav>
      </header>

      <Section title="Your page">
        <PageSettings page={page} />
      </Section>

      <Section title="Photos">
        <PortfolioEditor
          items={page.portfolioItems}
          avatarUrl={page.avatarUrl}
          durable={mediaStoreIsDurable()}
        />
      </Section>

      <Section title="Services">
        <ServiceEditor
          services={services.map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            bookingMode: s.bookingMode,
            priceMode: s.priceMode,
            priceCents: s.priceCents,
            durationMinutes: s.durationMinutes,
            depositCents: s.depositCents,
            depositPercent: s.depositPercent,
            isActive: s.isActive,
          }))}
        />
      </Section>

      <Section title="Password">
        <PasswordSettings hasPassword={Boolean(account?.passwordHash)} />
      </Section>

      {calendar && (
        <Section title="Hours">
          <HoursEditor
            hours={{
              timezone: calendar.timezone,
              bufferAfterMinutes: calendar.bufferAfterMinutes,
              minNoticeHours: calendar.minNoticeHours,
              rules: calendar.availabilityRules.map((r) => ({
                weekday: r.weekday,
                startTime: r.startTime,
                endTime: r.endTime,
              })),
              exceptions: calendar.exceptions.map((e) => ({
                id: e.id,
                date: e.date,
                note: e.note,
              })),
            }}
          />
        </Section>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">{title}</h2>
      {children}
    </section>
  );
}
