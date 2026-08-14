"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { checkAvailability, getQuote, openSrsIsConfigured } from "@/lib/registrar/opensrs";
import { retailQuote } from "@/lib/domains/pricing";
import { RegistrantInput } from "@/lib/domains/registrant";
import { createDomainCheckout } from "@/lib/domains/purchase";
import { forgetHost } from "@/lib/domains/resolve";
import {
  isReservedHostname,
  normalizeHostname,
  registrableDomain,
  validateHostname,
} from "@/lib/domains/hostname";

/**
 * Buying and assigning a domain.
 *
 * Every write is scoped by the signed-in artist's shopId, the same rule the
 * rest of the dashboard follows: an id arriving from the client can never
 * reach another shop's row.
 */

export type Result = { ok: true } | { ok: false; error: string };

const DENIED = "That isn't yours to change.";

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export type DomainOption = {
  hostname: string;
  available: boolean;
  /** What the artist would pay, in cents. Null when we could not price it. */
  priceCents: number | null;
  message: string;
};

/**
 * Endings offered when someone types a bare name.
 *
 * .com first because it is what people mean, then the ones that read well for
 * this trade. Kept short deliberately: a wall of twenty endings is a worse
 * answer than four, and each one costs a registrar round-trip.
 */
const SUGGESTED_TLDS = ["com", "co", "studio", "ink"];

export async function searchDomains(query: string): Promise<
  { ok: true; options: DomainOption[] } | { ok: false; error: string }
> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (!openSrsIsConfigured()) return { ok: false, error: "Domains aren't switched on yet." };

  const raw = normalizeHostname(query);
  if (!raw) return { ok: false, error: "Type a name to search for." };
  if (raw.length > 63) return { ok: false, error: "That's too long for a domain." };

  const candidates = raw.includes(".")
    ? [registrableDomain(raw)]
    : // Strip anything that cannot appear in a label, so "lucy ink!" still
      // searches for something rather than erroring.
      SUGGESTED_TLDS.map((tld) => `${raw.replace(/[^a-z0-9-]/g, "")}.${tld}`);

  const options = await Promise.all(
    candidates.map(async (hostname): Promise<DomainOption | null> => {
      const validated = validateHostname(hostname);
      if (!validated.ok) return null;
      if (isReservedHostname(validated.hostname)) return null;

      try {
        const availability = await checkAvailability(validated.hostname);
        if (availability.status !== "available") {
          return {
            hostname: validated.hostname,
            available: false,
            priceCents: null,
            message: availability.message,
          };
        }

        // Priced only when it is actually buyable — a quote for a taken domain
        // is a wasted call on a screen where the artist is waiting.
        const quote = retailQuote(await getQuote(validated.hostname, 1));
        return {
          hostname: validated.hostname,
          available: true,
          priceCents: quote.retailTotalCents,
          message: "per year",
        };
      } catch {
        // One ending failing should not empty the whole list.
        return null;
      }
    })
  );

  const found = options.filter((option): option is DomainOption => option !== null);
  if (found.length === 0) return { ok: false, error: "Couldn't check that one. Try another." };

  // Available first, then alphabetically, so the buyable ones are at the top.
  found.sort((a, b) => Number(b.available) - Number(a.available) || a.hostname.localeCompare(b.hostname));
  return { ok: true, options: found };
}

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------

/**
 * Starts checkout. Returns a Stripe URL for the client to send the artist to.
 *
 * A server action cannot redirect to a third-party host, so the URL comes back
 * and the browser follows it.
 */
export async function buyDomain(
  hostname: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return { ok: false, error: "Set up your page first." };

  const origin = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  return createDomainCheckout({
    shopId: artist.shopId,
    buyerUserId: artist.userId,
    pageId: page.id,
    hostname,
    origin,
  });
}

// ---------------------------------------------------------------------------
// Registrant details
// ---------------------------------------------------------------------------

export async function saveRegistrant(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = RegistrantInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  const fields = {
    firstName: data.firstName,
    lastName: data.lastName,
    // A solo artist has no company, and the registrar wants the field filled.
    // Their own shop name is the truthful answer.
    organizationName: data.organizationName || artist.shopName,
    email: data.email,
    phone: data.phone,
    address1: data.address1,
    address2: data.address2 || null,
    city: data.city,
    stateOrProvince: data.stateOrProvince,
    postalCode: data.postalCode,
    countryCode: data.countryCode,
  };

  await prisma.registrarProfile.upsert({
    where: { shopId: artist.shopId },
    create: { shopId: artist.shopId, ...fields },
    update: fields,
  });

  revalidatePath("/dashboard/domains");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------

const DomainId = z.string().min(1).max(40);

/**
 * Makes a domain the page's address.
 *
 * The demotion and the promotion happen in one transaction because a partial
 * unique index enforces at most one primary per page — doing them in two
 * statements would collide with it.
 */
export async function setPrimaryDomain(domainId: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (!DomainId.safeParse(domainId).success) return { ok: false, error: DENIED };

  const domain = await prisma.customDomain.findFirst({
    where: { id: domainId, shopId: artist.shopId },
    select: { id: true, hostname: true, status: true, pageId: true },
  });
  if (!domain) return { ok: false, error: DENIED };
  if (domain.status !== "ACTIVE") {
    return { ok: false, error: "That domain isn't live yet." };
  }
  if (!domain.pageId) return { ok: false, error: "Attach it to your page first." };

  await prisma.$transaction([
    prisma.customDomain.updateMany({
      where: { pageId: domain.pageId, isPrimary: true },
      data: { isPrimary: false },
    }),
    prisma.customDomain.update({ where: { id: domain.id }, data: { isPrimary: true } }),
  ]);

  forgetHost(domain.hostname);
  revalidatePath("/dashboard/domains");
  return { ok: true };
}

/**
 * Stops a domain serving the page, without giving it up.
 *
 * The registration is untouched: the artist paid for a year and still owns the
 * name. This only breaks the link between the hostname and the page, which is
 * why it does not ask for confirmation — nothing is lost by it.
 */
export async function detachDomain(domainId: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (!DomainId.safeParse(domainId).success) return { ok: false, error: DENIED };

  const domain = await prisma.customDomain.findFirst({
    where: { id: domainId, shopId: artist.shopId },
    select: { id: true, hostname: true },
  });
  if (!domain) return { ok: false, error: DENIED };

  await prisma.customDomain.update({
    where: { id: domain.id },
    data: { pageId: null, isPrimary: false },
  });

  // The host cache would otherwise keep serving the page for up to a minute.
  forgetHost(domain.hostname);
  revalidatePath("/dashboard/domains");
  return { ok: true };
}

/** Points an owned-but-unattached domain back at the shop's page. */
export async function attachDomain(domainId: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (!DomainId.safeParse(domainId).success) return { ok: false, error: DENIED };

  const [domain, page] = await Promise.all([
    prisma.customDomain.findFirst({
      where: { id: domainId, shopId: artist.shopId },
      select: { id: true, hostname: true },
    }),
    prisma.page.findFirst({ where: { shopId: artist.shopId }, select: { id: true } }),
  ]);
  if (!domain || !page) return { ok: false, error: DENIED };

  await prisma.customDomain.update({
    where: { id: domain.id },
    data: { pageId: page.id },
  });

  forgetHost(domain.hostname);
  revalidatePath("/dashboard/domains");
  return { ok: true };
}
