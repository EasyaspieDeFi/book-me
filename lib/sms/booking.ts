import "server-only";
import { prisma } from "@/lib/db";
import { sendSms, toE164 } from "./send";
import { formatFullDateTime, zoneAbbreviation } from "@/lib/timezone";

/**
 * Booking texts.
 *
 * Three messages across a booking's life, which is the whole value: a
 * confirmation so the client has the link, a reminder the day before so they
 * turn up, and a deposit receipt. PLAN.md §4 prices this as a Pro feature —
 * it costs real money per message, unlike email.
 *
 * Every template is a pure function so the wording can be tested without a
 * Twilio account. Length matters: over 160 GSM-7 characters Twilio bills two
 * segments, so a sloppy template doubles the running cost of the product.
 */

/**
 * The premium gate.
 *
 * One function, so that when subscriptions exist this becomes a plan lookup
 * and nothing else in the codebase has to change.
 */
export function smsIsEnabledFor(shop: { smsEnabled: boolean }): boolean {
  return shop.smsEnabled === true;
}

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export type BookingSmsData = {
  clientPhone: string | null;
  clientName: string;
  shopName: string;
  serviceName: string | null;
  startsAt: Date | null;
  timezone: string;
  manageToken: string;
};

function whenLine(data: BookingSmsData): string | null {
  if (!data.startsAt) return null;
  return `${formatFullDateTime(data.startsAt, data.timezone)} ${zoneAbbreviation(data.startsAt, data.timezone)}`;
}

/**
 * First contact, so it carries the opt-out.
 *
 * US carriers require an obvious way out on the first message of a
 * conversation. Twilio honours STOP automatically at the account level, but
 * the words still have to appear or the campaign gets flagged.
 */
export function bookingConfirmedSms(data: BookingSmsData): string {
  const when = whenLine(data);
  const what = data.serviceName ? ` for ${data.serviceName}` : "";
  const head = when
    ? `${data.shopName}: you're booked${what} on ${when}.`
    : `${data.shopName}: we got your request${what}.`;

  return `${head} Manage or cancel: ${appUrl()}/book/manage/${data.manageToken}\nReply STOP to opt out.`;
}

/** The day-before nudge — the message that actually reduces no-shows. */
export function reminderSms(data: BookingSmsData): string {
  const when = whenLine(data);
  const what = data.serviceName ? ` (${data.serviceName})` : "";
  return `${data.shopName}: reminder — you're booked${what} ${when ? `on ${when}` : "soon"}. Need to change it? ${appUrl()}/book/manage/${data.manageToken}`;
}

/** Sent when a card deposit settles, so the client has proof the slot is held. */
export function depositConfirmedSms(data: BookingSmsData): string {
  const when = whenLine(data);
  return `${data.shopName}: deposit received — your slot${when ? ` on ${when}` : ""} is confirmed. ${appUrl()}/book/manage/${data.manageToken}`;
}

/**
 * Sends, and never throws.
 *
 * A texting failure must not fail a booking. A client with a confirmed
 * appointment and no text is a minor annoyance; a booking that 500s because
 * Twilio was down is lost money.
 */
async function safeSend(to: string | null, body: string): Promise<void> {
  if (!to) return;

  const phone = toE164(to);
  if (!phone) return;

  // The one funnel every booking text goes through, which is why the opt-out
  // check lives here rather than at each call site. Twilio blocks a STOPped
  // number at the carrier level anyway — but it bills for the rejection, and
  // "we tried and were blocked" is not the story you want to tell about
  // someone who asked you to stop.
  const optedOut = await prisma.smsOptOut.findUnique({
    where: { phone },
    select: { phone: true },
  });
  if (optedOut) return;

  try {
    await sendSms({ to: phone, body });
  } catch (error) {
    console.error("[sms] send failed", error);
  }
}

export async function sendBookingConfirmedSms(data: BookingSmsData): Promise<void> {
  await safeSend(data.clientPhone, bookingConfirmedSms(data));
}

export async function sendReminderSms(data: BookingSmsData): Promise<void> {
  await safeSend(data.clientPhone, reminderSms(data));
}

export async function sendDepositConfirmedSms(data: BookingSmsData): Promise<void> {
  await safeSend(data.clientPhone, depositConfirmedSms(data));
}
