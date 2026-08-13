import { after } from "next/server";
import { headers } from "next/headers";
import type { EventType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isBot, visitorHash } from "./visitor";

/**
 * Server-side event capture.
 *
 * Two rules this must never break:
 *  - It must not block the response. Everything runs inside `after()`, which
 *    Next executes once the response has streamed.
 *  - It must not be able to break the page. Analytics failing is not a reason
 *    for an artist's bio link to 500, so errors are swallowed and logged.
 */

export type Utm = {
  utmSource?: string | undefined;
  utmMedium?: string | undefined;
  utmCampaign?: string | undefined;
};

export type TrackInput = {
  shopId: string;
  type: EventType;
  pageId?: string;
  serviceId?: string;
  bookingId?: string;
  /**
   * Passed in by the caller from its own searchParams. It cannot be read from
   * headers here: `referer` is the PREVIOUS page, so parsing it would attribute
   * a visit to whatever campaign brought the user to the page before this one.
   */
  utm?: Utm;
};

type RequestContext = {
  userAgent: string | null;
  ip: string | null;
  referrer: string | null;
};

async function requestContext(): Promise<RequestContext> {
  const h = await headers();
  // x-forwarded-for is a list; the client is the first entry.
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip");

  return {
    userAgent: h.get("user-agent"),
    ip: ip || null,
    referrer: h.get("referer"),
  };
}

/** Pulls the standard UTM keys out of a page's resolved searchParams. */
export function utmFromSearchParams(
  params: Record<string, string | string[] | undefined> | undefined
): Utm {
  const one = (key: string) => {
    const value = params?.[key];
    return (Array.isArray(value) ? value[0] : value) || undefined;
  };
  return {
    utmSource: one("utm_source"),
    utmMedium: one("utm_medium"),
    utmCampaign: one("utm_campaign"),
  };
}

/**
 * Reads request headers during render, then defers only the write.
 *
 * `headers()` cannot be called inside `after()` — the request context is gone
 * by then — so the two halves have to be split exactly this way: capture
 * synchronously, persist afterwards.
 */
export async function track(input: TrackInput): Promise<void> {
  const ctx = await requestContext();
  if (isBot(ctx.userAgent)) return;

  after(async () => {
    try {
      await prisma.pageEvent.create({
        data: {
          shopId: input.shopId,
          type: input.type,
          pageId: input.pageId ?? null,
          serviceId: input.serviceId ?? null,
          bookingId: input.bookingId ?? null,
          referrer: ctx.referrer,
          utmSource: input.utm?.utmSource ?? null,
          utmMedium: input.utm?.utmMedium ?? null,
          utmCampaign: input.utm?.utmCampaign ?? null,
          visitorHash: visitorHash({ ip: ctx.ip, userAgent: ctx.userAgent }),
        },
      });
    } catch (err) {
      console.error("[analytics] failed to record event", err);
    }
  });
}
