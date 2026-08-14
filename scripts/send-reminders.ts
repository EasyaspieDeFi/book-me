import { createRequire } from "node:module";

const { loadEnvConfig } = createRequire(import.meta.url)("@next/env") as {
  loadEnvConfig: (dir: string) => unknown;
};
loadEnvConfig(process.cwd());

/**
 * The day-before reminder run.
 *
 *   npm run sms:reminders          # send
 *   npm run sms:reminders -- --dry # list what would go, send nothing
 *
 * Schedule hourly. The window is deliberately wider than the interval so a
 * missed run (laptop asleep, deploy in progress) still catches its bookings on
 * the next pass rather than silently skipping them.
 *
 * `reminderSentAt` is what stops a client being texted twice — it is written in
 * the same statement that claims the booking, so two overlapping runs cannot
 * both pick up the same row.
 */

const HOURS_AHEAD_MIN = 20;
const HOURS_AHEAD_MAX = 28;

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry");

  const { prisma } = await import("@/lib/db");
  const { smsIsEnabledFor, reminderSms, sendReminderSms } = await import("@/lib/sms/booking");
  const { toE164 } = await import("@/lib/sms/send");

  const now = new Date();
  const from = new Date(now.getTime() + HOURS_AHEAD_MIN * 3_600_000);
  const to = new Date(now.getTime() + HOURS_AHEAD_MAX * 3_600_000);

  const due = await prisma.booking.findMany({
    where: {
      startsAt: { gte: from, lte: to },
      reminderSentAt: null,
      // Only appointments that are actually happening. Reminding someone about
      // a booking they cancelled is worse than not reminding them at all.
      status: { in: ["CONFIRMED", "PENDING_DEPOSIT"] },
      phone: { not: null },
      shop: { smsEnabled: true },
    },
    select: {
      id: true,
      name: true,
      phone: true,
      startsAt: true,
      manageToken: true,
      service: { select: { name: true } },
      shop: { select: { name: true, smsEnabled: true } },
      calendar: { select: { timezone: true } },
    },
  });

  console.log(
    `${due.length} reminder(s) due between ${from.toISOString()} and ${to.toISOString()}${dryRun ? " — DRY RUN" : ""}`
  );

  let sent = 0;
  for (const booking of due) {
    // Re-checked per row rather than trusted from the query: the shop's plan
    // could have lapsed between the query and this line, and the query filter
    // and the gate should never be two sources of truth.
    if (!smsIsEnabledFor(booking.shop)) continue;

    const phone = toE164(booking.phone);
    if (!phone) {
      console.log(`  skip ${booking.id} — unusable phone number`);
      continue;
    }

    const data = {
      clientPhone: phone,
      clientName: booking.name,
      shopName: booking.shop.name,
      serviceName: booking.service?.name ?? null,
      startsAt: booking.startsAt,
      timezone: booking.calendar?.timezone ?? "UTC",
      manageToken: booking.manageToken,
    };

    if (dryRun) {
      console.log(`  would text ${phone}: ${reminderSms(data)}`);
      continue;
    }

    // Claimed BEFORE sending. If the send then fails, this client gets no
    // reminder — which is the right way round: texting someone twice about the
    // same appointment is the worse outcome, and the failure is logged.
    const claimed = await prisma.booking.updateMany({
      where: { id: booking.id, reminderSentAt: null },
      data: { reminderSentAt: new Date() },
    });
    if (claimed.count === 0) continue; // another run got there first

    await sendReminderSms(data);
    sent += 1;
  }

  if (!dryRun) console.log(`sent ${sent}`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
