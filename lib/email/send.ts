import { BRAND } from "@/lib/brand";
import { brandedEmailHtml, textToHtml } from "./brand";

/**
 * Outbound email.
 *
 * Sending is OFF unless BOOKING_EMAILS_ENABLED=1. In development the message is
 * logged instead, so a magic link is usable from the terminal without wiring a
 * provider — and so no test run can ever email a real client.
 */

export type Email = {
  to: string;
  subject: string;
  text: string;
  /** Supply only to override the branded shell built from `text`. */
  html?: string;
  /** The inbox preview line. Defaults to the first line of `text`. */
  preheader?: string;
  /**
   * Where a reply should go, when that is not us. Used for forwarded client
   * messages so the artist can just hit reply and reach the person.
   */
  replyTo?: string;
};

export type SendResult = { delivered: boolean; via: "resend" | "console"; id?: string };

function enabled(): boolean {
  return process.env.BOOKING_EMAILS_ENABLED === "1";
}

function fromAddress(): string {
  return process.env.EMAIL_FROM || `${BRAND.name} <onboarding@resend.dev>`;
}

export async function sendEmail(email: Email): Promise<SendResult> {
  if (!enabled() || !process.env.RESEND_API_KEY) {
    // Deliberately the whole body: the magic link is in it, and this is how you
    // log in during development.
    console.log(
      [
        "",
        "─".repeat(64),
        `EMAIL (not sent — BOOKING_EMAILS_ENABLED is off)`,
        `To:      ${email.to}`,
        `Subject: ${email.subject}`,
        "",
        email.text,
        "─".repeat(64),
        "",
      ].join("\n")
    );
    return { delivered: false, via: "console" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [email.to],
      subject: email.subject,
      // Resend's field name; omitted entirely when unset rather than sent null.
      ...(email.replyTo ? { reply_to: email.replyTo } : {}),
      // Both parts, always. The text body stays the source of truth — the HTML
      // half is generated from it here rather than at each call site, so a
      // message can never ship with the two halves saying different things.
      text: email.text,
      html:
        email.html ??
        brandedEmailHtml({
          body: textToHtml(email.text),
          preheader: email.preheader ?? email.text.split("\n")[0],
        }),
    }),
  });

  if (!res.ok) {
    // Never let the provider's response body reach a caller — it echoes the
    // request, which for a magic link contains the token.
    throw new Error(`Email send failed: ${res.status}`);
  }

  const body = (await res.json()) as { id?: string };
  return { delivered: true, via: "resend", id: body.id };
}
