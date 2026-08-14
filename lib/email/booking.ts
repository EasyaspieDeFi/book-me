import { sendEmail } from "./send";
import { formatCents, formatDuration } from "@/lib/money";
import { formatFullDateTime, zoneAbbreviation } from "@/lib/timezone";

/**
 * Booking notifications.
 *
 * Every send is wrapped so a mail failure can never fail the booking itself —
 * a client who paid a deposit and got no email is recoverable; a booking that
 * 500s because Resend was down is not.
 */

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export type BookingEmailData = {
  clientName: string;
  clientEmail: string;
  artistEmail: string;
  shopName: string;
  serviceName: string | null;
  startsAt: Date | null;
  durationMinutes: number | null;
  timezone: string;
  depositCents: number | null;
  manageToken: string;
  isInquiry: boolean;
};

/** Renders the time with an explicit zone. Never show a bare wall clock. */
function whenLine(data: BookingEmailData): string | null {
  if (!data.startsAt) return null;
  const when = formatFullDateTime(data.startsAt, data.timezone);
  const zone = zoneAbbreviation(data.startsAt, data.timezone);
  const length = data.durationMinutes ? ` (${formatDuration(data.durationMinutes)})` : "";
  return `${when} ${zone}${length}`;
}

async function safeSend(email: Parameters<typeof sendEmail>[0]): Promise<void> {
  try {
    await sendEmail(email);
  } catch (err) {
    console.error("[email] send failed", err);
  }
}

export async function sendBookingReceivedEmails(data: BookingEmailData): Promise<void> {
  const manageUrl = `${appUrl()}/book/manage/${data.manageToken}`;
  const when = whenLine(data);

  const clientLines = data.isInquiry
    ? [
        `Thanks — ${data.shopName} has your request.`,
        "",
        `Service: ${data.serviceName ?? "—"}`,
        "",
        "They'll reply with a quote. You'll get an email when they do.",
      ]
    : [
        `Your booking with ${data.shopName} is in.`,
        "",
        `Service: ${data.serviceName ?? "—"}`,
        when ? `When:    ${when}` : "",
        data.depositCents
          ? `\nThis slot isn't held until your ${formatCents(data.depositCents)} deposit arrives.`
          : "",
      ];

  await safeSend({
    to: data.clientEmail,
    subject: data.isInquiry
      ? `Your request to ${data.shopName}`
      : `Your booking with ${data.shopName}`,
    text: [...clientLines.filter(Boolean), "", "View or change it:", manageUrl].join("\n"),
  });

  await safeSend({
    to: data.artistEmail,
    subject: data.isInquiry
      ? `New inquiry — ${data.clientName}`
      : `New booking — ${data.clientName}`,
    text: [
      `${data.clientName} (${data.clientEmail})`,
      `Service: ${data.serviceName ?? "—"}`,
      when ? `When:    ${when}` : "",
      data.depositCents ? `Deposit: ${formatCents(data.depositCents)} — not yet confirmed` : "",
      "",
      `${appUrl()}/dashboard`,
    ]
      .filter(Boolean)
      .join("\n"),
  });
}

export async function sendDepositConfirmedEmail(data: BookingEmailData): Promise<void> {
  const when = whenLine(data);
  await safeSend({
    to: data.clientEmail,
    subject: `You're confirmed with ${data.shopName}`,
    text: [
      `${data.shopName} confirmed your deposit. Your booking is locked in.`,
      "",
      `Service: ${data.serviceName ?? "—"}`,
      when ? `When:    ${when}` : "",
      "",
      "View or change it:",
      `${appUrl()}/book/manage/${data.manageToken}`,
    ]
      .filter(Boolean)
      .join("\n"),
  });
}

/**
 * A client's text reply, forwarded to the artist.
 *
 * With one shared sending number the artist never sees the inbound message —
 * it arrives at the platform's number, not theirs. Without this, a client
 * asking "can I move to 3pm?" is answered by silence, which is worse than
 * never having texted them at all.
 *
 * Reply-To is set to the client's own email where we have one, so the artist
 * can just hit reply and land in a normal conversation rather than being
 * bounced back into the app.
 */
export async function sendClientReplyEmail(data: {
  artistEmail: string;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string;
  body: string;
  manageToken: string | null;
}): Promise<void> {
  if (!data.artistEmail) return;

  const who = data.clientName ? `${data.clientName} (${data.clientPhone})` : data.clientPhone;
  const link = data.manageToken ? `${appUrl()}/book/manage/${data.manageToken}` : null;

  await safeSend({
    to: data.artistEmail,
    subject: `Text from ${who}`,
    replyTo: data.clientEmail ?? undefined,
    text: [
      `${who} replied to their appointment reminder:`,
      "",
      `  "${data.body}"`,
      "",
      link ? `Their booking: ${link}` : "We couldn't match this to a booking.",
      "",
      data.clientEmail
        ? "Reply to this email to answer them directly."
        : "No email on file for this client — reply by text from your own phone.",
    ].join("\n"),
  });
}
