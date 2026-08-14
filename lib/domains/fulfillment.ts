import "server-only";
import type Stripe from "stripe";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureZone, upsertRecord, configuredNameservers } from "./cloudflare";
import { registerDomain } from "@/lib/registrar/opensrs";

/**
 * Turning a settled payment into a working domain.
 *
 * This is the only irreversible path in the codebase: `registerDomain` spends
 * real money at the registry and cannot be undone by redeploying. The whole
 * shape of this file follows from that.
 *
 * **Two different things need protecting, and they pull in opposite
 * directions.** A replayed Stripe event must never register twice. But a
 * transient Cloudflare error must not permanently strand a domain someone has
 * already paid for — which is exactly what happens if a "seen this event" row
 * makes every retry a no-op.
 *
 * So the event claim guards only CONCURRENCY (two redeliveries arriving at
 * once), and is released when the attempt fails so Stripe's next retry can run.
 * What guards the money is the purchase row itself: once the registrar answers,
 * `registrarReference` is written, and a resumed attempt reads it and skips
 * straight to DNS. Registration happens once; everything after it is
 * idempotent and can be repeated as often as it takes.
 *
 * The zone is created BEFORE the registration, not after. Cloudflare assigns a
 * nameserver pair per zone, and those are what the registration must name;
 * registering against a guess leaves a window where the domain resolves
 * nowhere.
 */

/** A settled domain payment — the event that provisions. */
export function isDomainCheckoutEvent(event: Stripe.Event): boolean {
  if (event.type !== "checkout.session.completed") return false;
  const session = event.data.object as Stripe.Checkout.Session;
  return session.metadata?.type === "domain_registration";
}

/** An abandoned domain checkout — the event that releases the hostname. */
export function isDomainCheckoutExpiredEvent(event: Stripe.Event): boolean {
  if (event.type !== "checkout.session.expired") return false;
  const session = event.data.object as Stripe.Checkout.Session;
  return session.metadata?.type === "domain_registration";
}

/**
 * Gives an abandoned hostname back.
 *
 * Stripe expires an unpaid session after 24 hours. Without this the
 * reservation would sit as PENDING_PAYMENT indefinitely, showing in the
 * artist's own dashboard as "Waiting for payment" for a checkout they closed
 * yesterday, and reading as taken to anyone who asks the reservation directly.
 *
 * Deliberately narrow: only ever touches rows that are still unpaid. If the
 * payment settled and this event arrives out of order, the guards below leave
 * the paid domain completely alone.
 */
export async function releaseExpiredDomainCheckout(event: Stripe.Event): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const purchaseId = session.metadata?.domainPurchaseId;
  if (!purchaseId) return;

  const purchase = await prisma.domainPurchase.findUnique({
    where: { id: purchaseId },
    select: { id: true, checkoutStatus: true, customDomainId: true },
  });
  // COMPLETED means the money arrived; an expiry for a paid session is either
  // a duplicate or out of order, and must not undo a purchase.
  if (!purchase || purchase.checkoutStatus === "COMPLETED") return;

  await prisma.$transaction([
    prisma.domainPurchase.update({
      where: { id: purchase.id },
      data: { checkoutStatus: "FAILED", lastError: "Checkout expired before payment." },
    }),
    prisma.customDomain.deleteMany({
      // The status guard is what makes this safe to run late: a row that has
      // moved on to REGISTERING or ACTIVE is not eligible to be deleted.
      where: { id: purchase.customDomainId ?? "", status: "PENDING_PAYMENT" },
    }),
  ]);
}

/**
 * Records the event id, or reports that another delivery already holds it.
 * The insert IS the lock — the primary key rejects the second writer.
 */
async function claimEvent(event: Stripe.Event): Promise<boolean> {
  try {
    await prisma.webhookEvent.create({ data: { id: event.id, type: event.type } });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return false;
    }
    throw error;
  }
}

/** Lets Stripe's retry of a failed attempt run instead of being swallowed. */
async function releaseEvent(eventId: string): Promise<void> {
  await prisma.webhookEvent.deleteMany({ where: { id: eventId } });
}

export async function fulfillDomainCheckout(event: Stripe.Event): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const purchaseId = session.metadata?.domainPurchaseId;
  if (!purchaseId) throw new Error("Domain checkout is missing domainPurchaseId metadata.");

  if (!(await claimEvent(event))) return;

  try {
    await provision(purchaseId, session);
  } catch (error) {
    await releaseEvent(event.id);
    // Rethrown so Stripe records a failed delivery and retries, and so the
    // error reaches our logs rather than being silently absorbed.
    throw error;
  }
}

async function provision(purchaseId: string, session: Stripe.Checkout.Session): Promise<void> {
  const purchase = await prisma.domainPurchase.findUnique({
    where: { id: purchaseId },
    include: { shop: { include: { registrarProfile: true } } },
  });
  if (!purchase) throw new Error(`DomainPurchase ${purchaseId} not found.`);

  const domainId = purchase.customDomainId;
  if (!domainId) throw new Error(`DomainPurchase ${purchaseId} has no reserved hostname.`);

  // Record the money first, so the payment is never lost even if every step
  // below fails.
  await prisma.domainPurchase.update({
    where: { id: purchase.id },
    data: {
      checkoutStatus: "COMPLETED",
      stripePaymentIntentId:
        typeof session.payment_intent === "string" ? session.payment_intent : null,
    },
  });

  await prisma.customDomain.update({
    where: { id: domainId },
    data: { status: "REGISTERING", lastError: null },
  });

  try {
    const registrant = purchase.shop.registrarProfile;
    if (!registrant) throw new Error("The shop's registration details are missing.");

    const zone = await ensureZone(purchase.hostname);
    if (!zone.ok) throw new Error(zone.error);

    const nameservers = zone.nameservers.length >= 2 ? zone.nameservers : configuredNameservers();
    if (nameservers.length < 2) {
      throw new Error("No nameservers available for the new zone.");
    }

    // The resume point. A reference means the registry already has this domain
    // under our account and charged us for it — calling again would buy a
    // second year of a domain we own.
    const registration = purchase.registrarReference
      ? {
          registrarReference: purchase.registrarReference,
          expiresAt: purchase.registrationExpiresAt ?? new Date(Date.now() + 365 * 86_400_000),
        }
      : await registerDomain({
          domain: purchase.hostname,
          years: purchase.registrationYears,
          nameservers,
          registrant: {
            firstName: registrant.firstName,
            lastName: registrant.lastName,
            organizationName: registrant.organizationName,
            email: registrant.email,
            phone: registrant.phone,
            address1: registrant.address1,
            address2: registrant.address2,
            city: registrant.city,
            stateOrProvince: registrant.stateOrProvince,
            postalCode: registrant.postalCode,
            countryCode: registrant.countryCode,
          },
        });

    // Written before DNS, so a failure in the next step can never cause a
    // second registration on retry.
    await prisma.domainPurchase.update({
      where: { id: purchase.id },
      data: {
        registrationStatus: "REGISTERED",
        registrarReference: registration.registrarReference,
        registrationExpiresAt: registration.expiresAt,
      },
    });

    const record = await upsertRecord(purchase.hostname, zone.zoneId);
    if (!record.ok) throw new Error(record.error);

    await prisma.$transaction(async (tx) => {
      const domain = await tx.customDomain.update({
        where: { id: domainId },
        data: {
          status: "ACTIVE",
          cloudflareZoneId: zone.zoneId,
          cloudflareRecordId: record.recordId,
          registrationExpiresAt: registration.expiresAt,
          lastError: null,
        },
      });

      // The first working domain becomes the page's address. A later one does
      // not silently steal it — replacing the canonical link is a decision the
      // artist makes in the dashboard, not a side effect of buying.
      if (domain.pageId) {
        const hasPrimary = await tx.customDomain.findFirst({
          where: { pageId: domain.pageId, isPrimary: true },
          select: { id: true },
        });
        if (!hasPrimary) {
          await tx.customDomain.update({ where: { id: domain.id }, data: { isPrimary: true } });
        }
      }

      await tx.domainPurchase.update({
        where: { id: purchase.id },
        data: { lastError: null },
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Registration failed.";

    await prisma.$transaction([
      prisma.domainPurchase.update({
        where: { id: purchase.id },
        // registrationStatus is left alone: if the registrar already answered,
        // this is a DNS failure on an owned domain, and overwriting REGISTERED
        // with FAILED would lose the fact that we hold it.
        data: { lastError: message },
      }),
      prisma.customDomain.updateMany({
        where: { id: domainId },
        data: { status: "FAILED", lastError: message },
      }),
    ]);

    throw error;
  }
}
