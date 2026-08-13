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
  html?: string;
};

export type SendResult = { delivered: boolean; via: "resend" | "console"; id?: string };

function enabled(): boolean {
  return process.env.BOOKING_EMAILS_ENABLED === "1";
}

function fromAddress(): string {
  return process.env.EMAIL_FROM || "book-me <onboarding@resend.dev>";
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
      text: email.text,
      ...(email.html ? { html: email.html } : {}),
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
