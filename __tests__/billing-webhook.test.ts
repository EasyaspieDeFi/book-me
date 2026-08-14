import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import type { Stripe as StripeTypes } from "stripe";

/**
 * The webhook front door.
 *
 * This is the one public endpoint that can cause us to spend money, so the
 * tests that matter are the ones about what it REFUSES. A forged
 * `checkout.session.completed` naming a real purchase id would otherwise have
 * us register a domain at our own expense — signature verification is the only
 * thing standing between that request and the registrar.
 *
 * No live keys involved: Stripe's SDK can sign a payload with an arbitrary
 * secret, which is exactly what its own servers do, so the verification path
 * is exercised for real rather than mocked out.
 */

const SECRET = "whsec_test_secret_for_signing_only";

const headerStore = { signature: null as string | null };

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => (name === "stripe-signature" ? headerStore.signature : null),
  }),
}));

/** Import after the mock is registered, so the route picks it up. */
async function loadRoute() {
  return (await import("@/app/api/billing/webhook/route")).POST;
}

function sessionEvent(overrides: {
  type: string;
  metadata?: Record<string, string>;
  id?: string;
}): string {
  return JSON.stringify({
    id: overrides.id ?? "evt_test_1",
    object: "event",
    type: overrides.type,
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        metadata: overrides.metadata ?? {},
        payment_intent: "pi_test_1",
      },
    },
  });
}

function sign(payload: string): string {
  return Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
}

function post(payload: string): Request {
  return new Request("https://book.me/api/billing/webhook", { method: "POST", body: payload });
}

beforeEach(() => {
  vi.resetModules();
  headerStore.signature = null;
  process.env.STRIPE_SECRET_KEY = "sk_test_not_used_for_verification";
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
});

describe("POST /api/billing/webhook", () => {
  it("rejects a payload with no signature at all", async () => {
    const POST = await loadRoute();
    const response = await POST(post(sessionEvent({ type: "checkout.session.completed" })));
    expect(response.status).toBe(400);
  });

  it("rejects a forged payload signed with the wrong secret", async () => {
    const payload = sessionEvent({
      type: "checkout.session.completed",
      metadata: { type: "domain_registration", domainPurchaseId: "victim-purchase-id" },
    });
    headerStore.signature = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_attacker_guess",
    });

    const POST = await loadRoute();
    // 400 rather than 500: a bad signature is not something Stripe should
    // retry, and this must never reach fulfilment.
    expect((await POST(post(payload))).status).toBe(400);
  });

  it("rejects a correctly signed payload whose body was altered afterwards", async () => {
    const original = sessionEvent({ type: "checkout.session.completed" });
    headerStore.signature = sign(original);

    const tampered = sessionEvent({
      type: "checkout.session.completed",
      metadata: { type: "domain_registration", domainPurchaseId: "swapped-in" },
    });

    const POST = await loadRoute();
    expect((await POST(post(tampered))).status).toBe(400);
  });

  it("refuses to act at all when no webhook secret is configured", async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    const payload = sessionEvent({ type: "checkout.session.completed" });
    headerStore.signature = sign(payload);

    const POST = await loadRoute();
    // 503, not 200: unconfigured must not read as "handled successfully", or
    // Stripe stops redelivering events we never processed.
    expect((await POST(post(payload))).status).toBe(503);
  });

  it("acknowledges a validly signed event it does not handle, without processing it", async () => {
    const payload = sessionEvent({ type: "invoice.paid" });
    headerStore.signature = sign(payload);

    const POST = await loadRoute();
    // 204: Stripe sends every subscribed type, and a 4xx for one we ignore
    // would show as a failing endpoint.
    expect((await POST(post(payload))).status).toBe(204);
  });

  it("ignores a checkout that isn't ours, even correctly signed", async () => {
    // No domain_registration marker — some other future Stripe flow. It must
    // not fall through into domain fulfilment.
    const payload = sessionEvent({
      type: "checkout.session.completed",
      metadata: { type: "something_else" },
    });
    headerStore.signature = sign(payload);

    const POST = await loadRoute();
    expect((await POST(post(payload))).status).toBe(204);
  });
});

describe("event classification", () => {
  it("separates the event that provisions from the one that releases", async () => {
    const { isDomainCheckoutEvent, isDomainCheckoutExpiredEvent } = await import(
      "@/lib/domains/fulfillment"
    );

    const asEvent = (type: string, metadata: Record<string, string>) =>
      ({ type, data: { object: { metadata } } }) as unknown as StripeTypes.Event;

    const ours = { type: "domain_registration", domainPurchaseId: "p1" };

    expect(isDomainCheckoutEvent(asEvent("checkout.session.completed", ours))).toBe(true);
    expect(isDomainCheckoutEvent(asEvent("checkout.session.expired", ours))).toBe(false);

    expect(isDomainCheckoutExpiredEvent(asEvent("checkout.session.expired", ours))).toBe(true);
    expect(isDomainCheckoutExpiredEvent(asEvent("checkout.session.completed", ours))).toBe(false);

    // A booking deposit or any other future Stripe use must not be mistaken
    // for a domain purchase.
    for (const type of ["checkout.session.completed", "checkout.session.expired"]) {
      expect(isDomainCheckoutEvent(asEvent(type, { type: "deposit" }))).toBe(false);
      expect(isDomainCheckoutExpiredEvent(asEvent(type, { type: "deposit" }))).toBe(false);
    }
  });
});
