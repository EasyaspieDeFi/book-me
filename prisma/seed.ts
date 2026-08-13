import { PrismaClient } from "@prisma/client";
import { templateFor } from "@/lib/onboarding/templates";
import { PRESETS } from "@/lib/page/theme";
import { CONTENT_VERSION, HeaderSchema } from "@/lib/page/content";

/**
 * Two shops, one per trade, because the whole design bet is that a single
 * model serves both. If a change makes only one of these look right, the
 * abstraction is wrong.
 *
 * Idempotent: re-running replaces the seeded shops rather than duplicating.
 */

const prisma = new PrismaClient();

const TATTOO_SLUG = "lucyink";
const HAIR_SLUG = "salonmar";
const NAILS_SLUG = "nailsbyrio";

const SEED_EMAILS = ["lucy@example.com", "mar@example.com", "rio@example.com"];

// Fixed so dev URLs survive a re-seed, but long enough to pass the same
// shape check a real token does (see lib/booking/token.ts).
const DEMO_CONFIRMED_TOKEN = "demo-confirmed-0000000000000000";
const DEMO_INQUIRY_TOKEN = "demo-inquiry-00000000000000000";

/**
 * Builds a page's contentJson. The demo shops each take a different preset —
 * including a light one — so the palette derivation is exercised against real
 * pages rather than only in tests.
 */
function content(
  presetId: string,
  header: Partial<import("@/lib/page/content").Header>,
  sections: unknown[]
) {
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  return {
    version: CONTENT_VERSION,
    theme: preset.theme,
    header: HeaderSchema.parse(header),
    sections,
  } as object;
}

const FORCE = process.argv.includes("--force");

/**
 * Which demo shops may be (re)created.
 *
 * These pages are reachable on the running service, so someone can open the
 * design editor and customise one — and re-seeding would delete it along with
 * any uploaded cover, theme and blocks, because seeding is a destructive
 * recreate. Existing shops are therefore skipped unless `--force` is passed.
 *
 *   npm run db:seed            # only creates what is missing
 *   npm run db:seed -- --force # wipes and recreates all three
 */
async function claimable(): Promise<Set<string>> {
  const all = [TATTOO_SLUG, HAIR_SLUG, NAILS_SLUG];
  const existing = await prisma.shop.findMany({
    where: { slug: { in: all } },
    select: { slug: true },
  });
  const taken = new Set(existing.map((s) => s.slug));

  if (!FORCE) {
    for (const slug of taken) {
      console.log(`  skipped @${slug} — already exists (use --force to recreate)`);
    }
    return new Set(all.filter((slug) => !taken.has(slug)));
  }

  // Deleting the shop cascades to pages, services, calendars, bookings and
  // memberships — but NOT to users, which a membership only references. They
  // have to go explicitly or the next run collides on User.email.
  await prisma.shop.deleteMany({ where: { slug: { in: all } } });
  await prisma.user.deleteMany({ where: { email: { in: SEED_EMAILS } } });
  return new Set(all);
}

async function seedTattoo() {
  const shop = await prisma.shop.create({
    data: {
      name: "Lucy Ink",
      slug: TATTOO_SLUG,
      trade: "TATTOO",
      members: {
        create: {
          role: "OWNER",
          user: {
            create: { email: "lucy@example.com", name: "Lucy Nakamura" },
          },
        },
      },
      payoutHandles: {
        create: [
          { provider: "CASHAPP", handle: "$lucyink" },
          { provider: "VENMO", handle: "@lucy-ink" },
        ],
      },
    },
    include: { members: true },
  });

  const ownerUserId = shop.members[0].userId;

  await prisma.page.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: TATTOO_SLUG,
      displayName: "Lucy Ink",
      bio: "Fine-line and blackwork. Portland, OR. Books open for fall.",
      instagramHandle: "lucy.ink",
      isPublished: true,
      contentJson: content(
        "ink",
        { layout: "cover", tagline: "Fine-line & blackwork · Portland" },
        [
          {
            id: "ann",
            type: "announcement",
            enabled: true,
            text: "Books open for October. Flash days on the last Sunday of the month.",
            emoji: "\u2728",
          },
          { id: "portfolio", type: "portfolio", enabled: true, title: "Recent work" },
          { id: "services", type: "services", enabled: true, title: null },
          {
            id: "faq",
            type: "faq",
            enabled: true,
            title: "Before you book",
            items: [
              { q: "Do you take walk-ins?", a: "Only on flash days. Everything else is booked ahead." },
              { q: "Is the deposit refundable?", a: "It comes off your final price. It is non-refundable if you cancel inside 48 hours." },
              { q: "Can I bring a friend?", a: "One person is fine. The studio is small." },
            ],
          },
          {
            id: "links",
            type: "links",
            enabled: true,
            title: null,
            items: [
              { label: "Aftercare instructions", url: "https://example.com/aftercare", emoji: "\ud83e\ude79" },
              { label: "Studio address", url: "https://example.com/studio", emoji: "\ud83d\udccd" },
            ],
          },
        ]
      ),
      portfolioItems: {
        create: [1, 2, 3, 4, 5, 6].map((n, i) => ({
          imageUrl: `/stock/tattoo/${n}.jpg`,
          sortnum: i,
        })),
      },
    },
  });

  // A tattoo artist runs both modes: flash and touch-ups are instant-bookable,
  // custom work is an inquiry. This is the case a single-mode product breaks on.
  await prisma.service.createMany({
    data: [
      {
        shopId: shop.id,
        ownerUserId,
        name: "Flash — small",
        description: "Pick from the current flash sheet. Palm-sized or under.",
        bookingMode: "INSTANT",
        priceMode: "FIXED",
        priceCents: 15000,
        durationMinutes: 60,
        depositCents: 5000,
        sortnum: 0,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Touch-up",
        description: "Free within 3 months of the original session.",
        bookingMode: "INSTANT",
        priceMode: "FIXED",
        priceCents: 0,
        durationMinutes: 30,
        sortnum: 1,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Custom piece",
        description: "Send your idea, references, placement and size. I'll quote you.",
        bookingMode: "INQUIRY",
        priceMode: "QUOTE",
        durationMinutes: 240,
        depositPercent: 20,
        sortnum: 2,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Full-day session",
        description: "For sleeves and large-scale work. Deposit holds the date.",
        bookingMode: "INQUIRY",
        priceMode: "FROM",
        priceCents: 90000,
        durationMinutes: 360,
        depositCents: 20000,
        sortnum: 3,
      },
    ],
  });

  const calendar = await prisma.bookingCalendar.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: "main",
      timezone: "America/Los_Angeles",
      bufferAfterMinutes: 15,
      minNoticeHours: 24,
      maxAdvanceDays: 60,
      availabilityRules: {
        // Tue-Sat, 11:00-19:00
        create: [2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          startTime: "11:00",
          endTime: "19:00",
        })),
      },
    },
  });

  // Guest spot — the kind of travel block a generic scheduler has no concept of.
  await prisma.availabilityException.createMany({
    data: ["2026-09-17", "2026-09-18", "2026-09-19"].map((date) => ({
      calendarId: calendar.id,
      date,
      isBlocked: true,
      note: "Guest spot — Seattle",
    })),
  });

  // A confirmed booking so the manage link has something to manage. Fixed
  // tokens keep the dev URLs stable across re-seeds.
  const flash = await prisma.service.findFirst({
    where: { shopId: shop.id, name: "Flash — small" },
  });

  const startsAt = nextWeekdayAt(2, 14); // next Tuesday, 14:00 UTC
  await prisma.booking.create({
    data: {
      shopId: shop.id,
      calendarId: calendar.id,
      serviceId: flash?.id ?? null,
      manageToken: DEMO_CONFIRMED_TOKEN,
      name: "Riley Chen",
      email: "riley@example.com",
      phone: "+15555550123",
      status: "CONFIRMED",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60000),
      bookerTimezone: "America/New_York",
      depositCents: 5000,
      depositStatus: "CLAIMED",
      paymentMethod: "CASHAPP_HANDOFF",
      depositClaimedAt: new Date(),
      depositTermsText:
        "The $50 deposit holds your slot and comes off the final price. It is non-refundable if you cancel within 48 hours.",
      depositTermsAcceptedAt: new Date(),
    },
  });

  await prisma.booking.create({
    data: {
      shopId: shop.id,
      manageToken: DEMO_INQUIRY_TOKEN,
      name: "Sam Okafor",
      email: "sam@example.com",
      status: "INQUIRY",
      message: "Half sleeve, botanical, want to talk through placement.",
      placement: "left forearm",
      sizeInches: "8x5",
      budgetCents: 120000,
    },
  });
}

/** The next occurrence of a weekday at a given UTC hour, always in the future. */
function nextWeekdayAt(weekday: number, utcHour: number): Date {
  const d = new Date();
  d.setUTCHours(utcHour, 0, 0, 0);
  const delta = (weekday - d.getUTCDay() + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + delta);
  return d;
}

async function seedHair() {
  const shop = await prisma.shop.create({
    data: {
      name: "Salon Mar",
      slug: HAIR_SLUG,
      trade: "HAIR",
      members: {
        create: {
          role: "OWNER",
          user: { create: { email: "mar@example.com", name: "Mar Delgado" } },
        },
      },
      payoutHandles: { create: [{ provider: "VENMO", handle: "@salon-mar" }] },
    },
    include: { members: true },
  });

  const ownerUserId = shop.members[0].userId;

  await prisma.page.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: HAIR_SLUG,
      displayName: "Salon Mar",
      bio: "Colour specialist — balayage, corrections, curly cuts. Oakland, CA.",
      instagramHandle: "salon.mar",
      isPublished: true,
      contentJson: content(
        "sage",
        { layout: "card", tagline: "Colour specialist · Oakland" },
        [
          { id: "services", type: "services", enabled: true, title: "The menu" },
          { id: "portfolio", type: "portfolio", enabled: true, title: "Recent colour" },
          {
            id: "quote",
            type: "quote",
            enabled: true,
            text: "First time in years I have left a salon with the colour I actually asked for.",
            attribution: "Danielle, client since 2024",
          },
          {
            id: "text",
            type: "text",
            enabled: true,
            title: "Patch tests",
            body: "If you are new to me and booking colour, I need to patch test you at least 48 hours before your appointment. It takes five minutes and you can drop in any afternoon.",
          },
        ]
      ),
      portfolioItems: {
        create: [1, 2, 3, 4, 5, 6].map((n, i) => ({
          imageUrl: `/stock/hair/${n}.jpg`,
          sortnum: i,
        })),
      },
    },
  });

  await prisma.service.createMany({
    data: [
      {
        shopId: shop.id,
        ownerUserId,
        name: "Cut & style",
        bookingMode: "INSTANT",
        priceMode: "FIXED",
        priceCents: 8500,
        durationMinutes: 60,
        sortnum: 0,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Root touch-up",
        bookingMode: "INSTANT",
        priceMode: "FIXED",
        priceCents: 11000,
        durationMinutes: 90,
        depositCents: 2500,
        sortnum: 1,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Full balayage",
        description: "Includes toner and blow-dry.",
        bookingMode: "INSTANT",
        priceMode: "FROM",
        priceCents: 28000,
        durationMinutes: 210,
        depositCents: 5000,
        sortnum: 2,
      },
      {
        shopId: shop.id,
        ownerUserId,
        name: "Colour correction",
        description: "Box dye, banding, or a colour that went wrong. Consult first.",
        bookingMode: "INQUIRY",
        priceMode: "QUOTE",
        durationMinutes: 300,
        depositPercent: 25,
        sortnum: 3,
      },
    ],
  });

  await prisma.bookingCalendar.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: "main",
      timezone: "America/Los_Angeles",
      bufferAfterMinutes: 0,
      minNoticeHours: 12,
      maxAdvanceDays: 90,
      availabilityRules: {
        // Wed-Sun, 09:00-17:00
        create: [3, 4, 5, 6, 0].map((weekday) => ({
          weekday,
          startTime: "09:00",
          endTime: "17:00",
        })),
      },
    },
  });
}

/**
 * A third trade, seeded from the same shared model as the other two. If adding
 * nails had needed a new concept rather than new template data, the "one
 * product, several trades" bet would have been wrong.
 */
async function seedNails() {
  const shop = await prisma.shop.create({
    data: {
      name: "Nails by Rio",
      slug: NAILS_SLUG,
      trade: "NAILS",
      members: {
        create: {
          role: "OWNER",
          user: { create: { email: "rio@example.com", name: "Rio Marchetti" } },
        },
      },
      payoutHandles: { create: [{ provider: "CASHAPP", handle: "$nailsbyrio" }] },
    },
    include: { members: true },
  });

  const ownerUserId = shop.members[0].userId;
  const template = templateFor("NAILS");

  await prisma.page.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: NAILS_SLUG,
      displayName: "Nails by Rio",
      bio: "Gel, acrylics and hand-painted art. Denver, CO.",
      instagramHandle: "nails.by.rio",
      isPublished: true,
      contentJson: content(
        "bubblegum",
        { layout: "centered", tagline: "Gel \u00b7 acrylic \u00b7 hand-painted" },
        [
          { id: "portfolio", type: "portfolio", enabled: true, title: "Sets" },
          { id: "services", type: "services", enabled: true, title: null },
          { id: "div", type: "divider", enabled: true, style: "sparkle" },
          {
            id: "text",
            type: "text",
            enabled: true,
            title: "Coming to your appointment",
            body: "Please arrive with bare nails if you can. If you are coming out of another set, book the soak-off alongside so there is time.",
          },
        ]
      ),
      portfolioItems: {
        create: [1, 2, 3, 4, 5, 6].map((n, i) => ({
          imageUrl: `/stock/nails/${n}.jpg`,
          sortnum: i,
        })),
      },
    },
  });

  // Straight from the onboarding template, so the seed and a real signup can
  // never drift apart.
  await prisma.service.createMany({
    data: template.services.map((svc, i) => ({
      shopId: shop.id,
      ownerUserId,
      name: svc.name,
      description: svc.description,
      bookingMode: svc.bookingMode,
      priceMode: svc.priceMode,
      priceCents: svc.priceCents,
      durationMinutes: svc.durationMinutes,
      depositCents: svc.depositCents,
      depositPercent: svc.depositPercent,
      sortnum: i,
    })),
  });

  await prisma.bookingCalendar.create({
    data: {
      shopId: shop.id,
      ownerUserId,
      slug: "main",
      timezone: "America/Denver",
      bufferAfterMinutes: template.bufferAfterMinutes,
      minNoticeHours: template.minNoticeHours,
      availabilityRules: { create: template.hours },
    },
  });
}

async function main() {
  const allowed = await claimable();
  if (allowed.has(TATTOO_SLUG)) await seedTattoo();
  if (allowed.has(HAIR_SLUG)) await seedHair();
  if (allowed.has(NAILS_SLUG)) await seedNails();
  const created = [...allowed];
  console.log(
    created.length
      ? `Seeded ${created.map((s) => `/@${s}`).join(", ")}`
      : "Nothing to seed — all demo shops already exist."
  );
  console.log(`  manage: /book/manage/${DEMO_CONFIRMED_TOKEN}`);
  console.log(`  manage: /book/manage/${DEMO_INQUIRY_TOKEN}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
