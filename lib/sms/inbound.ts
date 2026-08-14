import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Inbound SMS — replies from clients.
 *
 * With one shared sending number, a client who answers "can I move to 3pm?"
 * would otherwise be shouting into a void. This is the half that carries their
 * words back to the artist.
 *
 * Everything here is pure so the security-critical part — deciding whether a
 * request really came from Twilio — can be tested without a network or an
 * account.
 */

/**
 * Twilio's request signature.
 *
 * The scheme: take the exact URL Twilio called, append every POST parameter as
 * key+value in key order, HMAC-SHA1 it with the account's Auth Token, base64.
 *
 * Two things make this easy to get subtly wrong, and both are fatal:
 *
 * - **The URL must be the one Twilio used**, byte for byte, including scheme,
 *   host, port and query string. Behind a proxy the request's own Host header
 *   is attacker-controlled, so the caller reconstructs this from configuration
 *   rather than from headers.
 * - **Auth Token, not API Key.** Twilio signs with the account Auth Token even
 *   when you send using an API Key, so inbound validation needs the token even
 *   though the outbound path prefers keys.
 */
export function validateTwilioSignature(input: {
  url: string;
  params: Record<string, string>;
  signature: string | null;
  authToken: string;
}): boolean {
  if (!input.signature || !input.authToken) return false;

  const payload = Object.keys(input.params)
    .sort()
    .reduce((acc, key) => acc + key + input.params[key], input.url);

  const expected = createHmac("sha1", input.authToken).update(payload, "utf8").digest("base64");

  const a = Buffer.from(expected);
  const b = Buffer.from(input.signature);
  // Length check first: timingSafeEqual throws on a mismatch rather than
  // returning false, and the length is not the secret.
  return a.length === b.length && timingSafeEqual(a, b);
}

export type InboundKind = "STOP" | "HELP" | "REPLY";

/**
 * Carrier-mandated keywords, per CTIA.
 *
 * Twilio acts on these itself at the account level — a STOPped number is
 * blocked before we could send to it. We classify them anyway so that an
 * opt-out is recorded on our side (a blocked send is still a billed rejection)
 * and, more importantly, so a one-word "STOP" is never forwarded to an artist
 * as if it were a question about their appointment.
 */
const STOP_WORDS = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "optout"]);
const HELP_WORDS = new Set(["help", "info"]);

export function classifyInbound(body: string): InboundKind {
  // Carriers match on the whole message being the keyword, ignoring case and
  // surrounding punctuation — not on the word appearing somewhere inside it.
  // "Can I cancel my appointment?" is a question for the artist, not an
  // opt-out, and treating it as one would silently stop their reminders.
  const word = body.trim().toLowerCase().replace(/[.!?,]+$/, "");

  if (STOP_WORDS.has(word)) return "STOP";
  if (HELP_WORDS.has(word)) return "HELP";
  return "REPLY";
}

/** What we text back to someone who sends HELP. */
export function helpReply(): string {
  return "book-me appointment reminders. Manage your booking with the link in your confirmation. Reply STOP to opt out.";
}
