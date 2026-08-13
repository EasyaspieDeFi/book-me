import { prisma } from "@/lib/db";

/**
 * Links existing bookings to Client records.
 *
 * Bookings created before client linking existed have `clientId = null`, which
 * leaves their history invisible and their no-shows uncounted. Idempotent:
 * bookings that already have a client are skipped, so this is safe to re-run.
 *
 *   npm run db:backfill-clients
 */
async function main() {
  const orphans = await prisma.booking.findMany({
    where: { clientId: null },
    select: { id: true, shopId: true, name: true, email: true, phone: true, status: true, startsAt: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(`${orphans.length} booking(s) without a client`);

  let created = 0;
  let linked = 0;

  for (const booking of orphans) {
    const email = booking.email.trim().toLowerCase();

    const existing = await prisma.client.findUnique({
      where: { shopId_email: { shopId: booking.shopId, email } },
      select: { id: true },
    });

    const clientId =
      existing?.id ??
      (
        await prisma.client.create({
          data: {
            shopId: booking.shopId,
            name: booking.name,
            email,
            phone: booking.phone,
          },
          select: { id: true },
        })
      ).id;

    if (!existing) created += 1;

    await prisma.booking.update({ where: { id: booking.id }, data: { clientId } });
    linked += 1;

    // Rebuild the counters these bookings should already have contributed to.
    if (booking.status === "NO_SHOW") {
      await prisma.client.update({
        where: { id: clientId },
        data: { noShowCount: { increment: 1 } },
      });
    }
    if (booking.status === "COMPLETED" && booking.startsAt) {
      await prisma.client.update({
        where: { id: clientId },
        data: { lastVisitAt: booking.startsAt },
      });
    }
  }

  console.log(`linked ${linked} booking(s); created ${created} client(s)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
