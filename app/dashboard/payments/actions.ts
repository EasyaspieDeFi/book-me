"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import {
  createDashboardLink,
  createOnboardingLink,
  ensureConnectedAccount,
  refreshAccountStatus,
} from "@/lib/billing/connect";

/**
 * Connecting an artist's Stripe account.
 *
 * Every action is scoped to the signed-in artist's own shop; no id crosses the
 * wire, so there is nothing to forge.
 */

export type Result = { ok: true } | { ok: false; error: string };
export type LinkResult = { ok: true; url: string } | { ok: false; error: string };

const DENIED = "That isn't yours to change.";

function origin(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Creates the account if needed and returns a hosted onboarding URL.
 *
 * Stripe's links are single-use and expire quickly, so this is called fresh on
 * every click rather than stored anywhere.
 */
export async function startConnectOnboarding(): Promise<LinkResult> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const account = await ensureConnectedAccount(artist.shopId);
  if (!account.ok) return account;

  return createOnboardingLink({
    accountId: account.accountId,
    returnUrl: `${origin()}/dashboard/payments?connected=1`,
    // Stripe sends them here if the link went stale. Landing back on our page
    // just mints another one, so a slow afternoon is not a dead end.
    refreshUrl: `${origin()}/dashboard/payments?refresh=1`,
  });
}

/** A link into the artist's own Stripe Express dashboard. */
export async function openStripeDashboard(): Promise<LinkResult> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const shop = await prisma.shop.findUnique({
    where: { id: artist.shopId },
    select: { stripeAccountId: true },
  });
  if (!shop?.stripeAccountId) return { ok: false, error: "No Stripe account connected." };

  return createDashboardLink(shop.stripeAccountId);
}

/**
 * Pulls the live status from Stripe.
 *
 * Called when the artist returns from onboarding, because `account.updated` can
 * land after the redirect — and being told "not connected" on the page you were
 * just redirected to reads as the thing being broken.
 */
export async function syncConnectStatus(): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const shop = await prisma.shop.findUnique({
    where: { id: artist.shopId },
    select: { stripeAccountId: true },
  });
  if (!shop?.stripeAccountId) return { ok: false, error: "No Stripe account connected." };

  const status = await refreshAccountStatus(shop.stripeAccountId);
  if (!status) return { ok: false, error: "Couldn't reach Stripe." };

  revalidatePath("/dashboard/payments");
  return { ok: true };
}
