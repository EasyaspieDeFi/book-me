import "server-only";

/**
 * Outbound SMS, via Twilio's REST API.
 *
 * No SDK: sending a message is one form-encoded POST, and the SDK is a large
 * dependency to carry for it.
 *
 * Sending is OFF unless BOOKING_SMS_ENABLED=1 — the same shape as email, and
 * for the same reason: no test run or local experiment may ever text a real
 * client. Unlike email, the failure mode here has a bill attached, so the check
 * happens before anything reaches the network.
 */

export type Sms = {
  /** E.164. Anything else is rejected before it reaches Twilio. */
  to: string;
  body: string;
};

export type SmsResult = { delivered: boolean; via: "twilio" | "console"; sid?: string };

function enabled(): boolean {
  return process.env.BOOKING_SMS_ENABLED === "1";
}

/**
 * Which Twilio account the message is sent FROM.
 *
 * This is book-me's own subaccount, deliberately not the Totsuka parent.
 * Subaccounts separate usage, message logs, number inventory and — critically —
 * A2P 10DLC campaigns, so a loop in this codebase cannot burn the messaging
 * reputation the rest of the company sends on. It is also the only clean way to
 * answer "what did book-me spend on SMS last month".
 */
function sendingAccountSid(): string {
  return process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
}

/**
 * The credentials that sign the request.
 *
 * API Key preferred, Auth Token tolerated. The account Auth Token is the
 * master credential — it can close the account, move numbers and read every
 * message ever sent — and rotating it breaks every other service using it. An
 * API Key is scoped, independently revocable, and is what Twilio recommends
 * for application credentials.
 *
 * A parent-account API Key works against a subaccount, which is why the
 * authenticating identity and the sending account are read separately rather
 * than assumed to be the same SID.
 */
function credentials(): { user: string; pass: string } | null {
  const keySid = process.env.TWILIO_API_KEY_SID?.trim();
  const keySecret = process.env.TWILIO_API_KEY_SECRET?.trim();
  if (keySid && keySecret) return { user: keySid, pass: keySecret };

  const accountSid = sendingAccountSid();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (accountSid && authToken) return { user: accountSid, pass: authToken };

  return null;
}

export function smsIsConfigured(): boolean {
  return Boolean(sendingAccountSid() && credentials() && process.env.TWILIO_FROM_NUMBER?.trim());
}

/**
 * E.164, or null.
 *
 * Deliberately conservative: a number we cannot confidently normalise is not
 * texted at all. Twilio bills for a rejected message, and a wrong number means
 * texting a stranger about a stranger's appointment.
 *
 * A bare 10-digit input is assumed to be +1. That assumption is the reason this
 * returns null rather than guessing for anything longer without a country code.
 */
export function toE164(raw: string | null | undefined, defaultCountry = "1"): string | null {
  const input = String(raw ?? "").trim();
  if (!input) return null;

  if (input.startsWith("+")) {
    const digits = input.slice(1).replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }

  const digits = input.replace(/\D/g, "");
  if (digits.length === 10) return `+${defaultCountry}${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export async function sendSms(message: Sms): Promise<SmsResult> {
  const to = toE164(message.to);
  if (!to) {
    console.error("[sms] refused: not a usable phone number");
    return { delivered: false, via: "console" };
  }

  if (!enabled() || !smsIsConfigured()) {
    console.log(
      ["", "─".repeat(64), "SMS (not sent — BOOKING_SMS_ENABLED is off)", `To: ${to}`, "", message.body, "─".repeat(64), ""].join("\n")
    );
    return { delivered: false, via: "console" };
  }

  const account = sendingAccountSid();
  const auth = credentials()!;
  const from = process.env.TWILIO_FROM_NUMBER!.trim();

  const response = await fetch(
    // The account in the PATH is whose message this is and whose bill it lands
    // on — book-me's subaccount. The credentials in the header only say who is
    // allowed to ask. They are frequently not the same account.
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(account)}/Messages.json`,
    {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${auth.user}:${auth.pass}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: message.body }),
      signal: AbortSignal.timeout(10_000),
    }
  );

  if (!response.ok) {
    throw new Error(`Twilio refused the message: ${response.status} ${await response.text()}`);
  }

  const payload = (await response.json()) as { sid?: string };
  return { delivered: true, via: "twilio", sid: payload.sid };
}
