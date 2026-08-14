"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { sendBookingReceivedEmails } from "@/lib/email/booking";
import { sendBookingConfirmedSms, smsIsEnabledFor } from "@/lib/sms/booking";
import { prisma } from "@/lib/db";
import { getAvailability } from "@/lib/booking/availability";
import { newManageToken } from "@/lib/booking/token";
import { findOrCreateClient } from "@/lib/booking/client";
import { resolveDepositCents } from "@/lib/money";
import { track } from "@/lib/analytics/track";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

/**
 * Creating a booking is the most abusable surface in the product: it is public,
 * unauthenticated, and writes to an artist's calendar. Every request is rate
 * limited by IP, and a chosen slot is always re-derived server-side — the
 * picker is a convenience, never the authority.
 */

export type CreateResult =
  | { ok: true; manageToken: string }
  | { ok: false; error: string; field?: string };

const Common = z.object({
  name: z.string().trim().min(1, "Your name is required").max(80),
  email: z.string().trim().email("That email doesn't look right").max(160),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
});

const InstantInput = Common.extend({
  startsAtIso: z.string().datetime({ message: "Pick a time" }),
});

const InquiryInput = Common.extend({
  placement: z.string().trim().max(120).optional().or(z.literal("")),
  sizeInches: z.string().trim().max(60).optional().or(z.literal("")),
  budgetCents: z.number().int().nonnegative().max(100_000_00).nullable().optional(),
  referenceUrl: z.string().trim().url("That link doesn't look right").max(500).optional().or(z.literal("")),
});

async function guard(): Promise<{ ok: true } | { ok: false; error: string }> {
  const ip = clientIp(await headers());
  // Deliberately tighter than the manage limits: this one writes new rows.
  const result = rateLimit({ key: limitKey("booking-create", ip), limit: 8, windowSeconds: 600 });
  if (result.ok) return { ok: true };
  return { ok: false, error: `Too many requests. Try again in ${result.retryAfterSeconds} seconds.` };
}

/** Loads the service and confirms it belongs to the page being booked from. */
async function loadService(pageSlug: string, serviceId: string) {
  const page = await prisma.page.findFirst({
    where: { slug: pageSlug, isPublished: true },
    select: {
      id: true,
      shopId: true,
      displayName: true,
      shop: {
        select: {
          name: true,
          smsEnabled: true,
          // The owner is who gets told a booking came in.
          members: {
            where: { role: "OWNER" },
            select: { user: { select: { email: true } } },
            take: 1,
          },
        },
      },
    },
  });
  if (!page) return null;

  const service = await prisma.service.findFirst({
    // shopId scoping stops a service id from another shop being booked here.
    where: { id: serviceId, shopId: page.shopId, isActive: true },
  });
  if (!service) return null;

  return { page, service };
}

export async function createInstantBooking(
  pageSlug: string,
  serviceId: string,
  input: unknown
): Promise<CreateResult> {
  const guarded = await guard();
  if (!guarded.ok) return guarded;

  const parsed = InstantInput.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first.message, field: String(first.path[0] ?? "") };
  }
  const data = parsed.data;

  const found = await loadService(pageSlug, serviceId);
  if (!found) return { ok: false, error: "That service is no longer available." };
  const { page, service } = found;

  if (service.bookingMode !== "INSTANT") {
    return { ok: false, error: "This service is booked by request, not instantly." };
  }

  const calendar = await prisma.bookingCalendar.findFirst({
    where: { shopId: page.shopId, isActive: true },
    select: { id: true },
  });
  if (!calendar) return { ok: false, error: "This artist isn't taking bookings right now." };

  const requested = new Date(data.startsAtIso);
  const availability = await getAvailability({
    calendarId: calendar.id,
    durationMinutes: service.durationMinutes,
  });
  if (!availability) return { ok: false, error: "This artist isn't taking bookings right now." };

  // The authoritative check. Two people can pick the same slot at once, so the
  // loser has to be told rather than double-booked.
  const offered = availability.slots.some((s) => s.startsAt.getTime() === requested.getTime());
  if (!offered) return { ok: false, error: "That time was just taken. Please pick another." };

  const depositCents = resolveDepositCents(service);
  const manageToken = newManageToken();
  const clientId = await findOrCreateClient({
    shopId: page.shopId,
    name: data.name,
    email: data.email,
    phone: data.phone || null,
  });

  const booking = await prisma.booking.create({
    data: {
      shopId: page.shopId,
      calendarId: calendar.id,
      serviceId: service.id,
      clientId,
      manageToken,
      name: data.name,
      email: data.email,
      phone: data.phone || null,
      // Recorded only when they actually gave a number, next to the form line
      // saying it will be texted. "We have their number" is not consent.
      smsConsentAt: data.phone ? new Date() : null,
      message: data.message || null,
      startsAt: requested,
      endsAt: new Date(requested.getTime() + service.durationMinutes * 60000),
      bookerTimezone: availability.calendarTimezone,
      // A deposit-bearing service is not confirmed until the money lands.
      status: depositCents && depositCents > 0 ? "PENDING_DEPOSIT" : "CONFIRMED",
      depositCents: depositCents ?? null,
      depositStatus: depositCents && depositCents > 0 ? "REQUESTED" : "NONE",
    },
    select: { id: true, manageToken: true },
  });

  await track({
    shopId: page.shopId,
    type: "BOOKING_CREATED",
    pageId: page.id,
    serviceId: service.id,
    bookingId: booking.id,
  });

  // After the response: the client should not wait on an SMTP round trip.
  after(() =>
    sendBookingReceivedEmails({
      clientName: data.name,
      clientEmail: data.email,
      artistEmail: page.shop.members[0]?.user.email ?? "",
      shopName: page.shop.name,
      serviceName: service.name,
      startsAt: requested,
      durationMinutes: service.durationMinutes,
      timezone: availability.calendarTimezone,
      depositCents: depositCents ?? null,
      manageToken: booking.manageToken,
      isInquiry: false,
    })
  );

  // Texting is a paid feature and costs per message, so it is gated on the
  // shop rather than sent to everyone who left a number. Also after the
  // response — Twilio is slower than Resend, and neither belongs in the path
  // between a client tapping Book and seeing their confirmation.
  if (smsIsEnabledFor(page.shop) && data.phone) {
    after(() =>
      sendBookingConfirmedSms({
        clientPhone: data.phone || null,
        clientName: data.name,
        shopName: page.shop.name,
        serviceName: service.name,
        startsAt: requested,
        timezone: availability.calendarTimezone,
        manageToken: booking.manageToken,
      })
    );
  }

  return { ok: true, manageToken: booking.manageToken };
}

export async function createInquiry(
  pageSlug: string,
  serviceId: string,
  input: unknown
): Promise<CreateResult> {
  const guarded = await guard();
  if (!guarded.ok) return guarded;

  const parsed = InquiryInput.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first.message, field: String(first.path[0] ?? "") };
  }
  const data = parsed.data;

  const found = await loadService(pageSlug, serviceId);
  if (!found) return { ok: false, error: "That service is no longer available." };
  const { page, service } = found;

  const manageToken = newManageToken();
  const clientId = await findOrCreateClient({
    shopId: page.shopId,
    name: data.name,
    email: data.email,
    phone: data.phone || null,
  });

  const booking = await prisma.booking.create({
    data: {
      shopId: page.shopId,
      serviceId: service.id,
      clientId,
      manageToken,
      name: data.name,
      email: data.email,
      phone: data.phone || null,
      message: data.message || null,
      placement: data.placement || null,
      sizeInches: data.sizeInches || null,
      budgetCents: data.budgetCents ?? null,
      referenceUrl: data.referenceUrl || null,
      // No time and no price yet — the artist quotes, then it gets scheduled.
      status: "INQUIRY",
    },
    select: { id: true, manageToken: true },
  });

  await track({
    shopId: page.shopId,
    type: "BOOKING_CREATED",
    pageId: page.id,
    serviceId: service.id,
    bookingId: booking.id,
  });

  after(() =>
    sendBookingReceivedEmails({
      clientName: data.name,
      clientEmail: data.email,
      artistEmail: page.shop.members[0]?.user.email ?? "",
      shopName: page.shop.name,
      serviceName: service.name,
      startsAt: null,
      durationMinutes: null,
      timezone: "UTC",
      depositCents: null,
      manageToken: booking.manageToken,
      isInquiry: true,
    })
  );

  return { ok: true, manageToken: booking.manageToken };
}
