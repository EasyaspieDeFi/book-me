import { prisma } from "@/lib/db";

/**
 * Links a booking to a durable Client record.
 *
 * Without this, `Booking.clientId` is never set — which quietly disables three
 * things that already exist in the schema: the no-show counter (its increment
 * is unreachable), ClientNote (nothing to attach a colour formula to), and any
 * sense of who is a repeat client.
 *
 * Keyed on (shopId, email), which is already a unique index. Email is the only
 * identifier a client reliably re-enters the same way; phone numbers get typed
 * with and without country codes, and names get shortened.
 */
export async function findOrCreateClient(params: {
  shopId: string;
  name: string;
  email: string;
  phone?: string | null;
}): Promise<string> {
  const email = params.email.trim().toLowerCase();

  const existing = await prisma.client.findUnique({
    where: { shopId_email: { shopId: params.shopId, email } },
    select: { id: true, phone: true },
  });

  if (!existing) {
    const created = await prisma.client.create({
      data: {
        shopId: params.shopId,
        name: params.name,
        email,
        phone: params.phone || null,
      },
      select: { id: true },
    });
    return created.id;
  }

  await prisma.client.update({
    where: { id: existing.id },
    data: {
      // Latest booking wins for the name — someone who books as "jordan" then
      // "Jordan Reyes" should end up as the fuller version.
      name: params.name,
      // Phone only fills a gap. Overwriting a known number with a blank one
      // would lose the artist's only way to reach them.
      ...(params.phone && !existing.phone ? { phone: params.phone } : {}),
    },
  });

  return existing.id;
}

/** Records that a client actually came in. Drives "last seen" on the client list. */
export async function markClientVisited(clientId: string, when: Date): Promise<void> {
  await prisma.client.update({
    where: { id: clientId },
    data: { lastVisitAt: when },
  });
}
