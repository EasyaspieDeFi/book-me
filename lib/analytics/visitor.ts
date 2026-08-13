import { createHash } from "node:crypto";

/**
 * A visitor identifier that is useful for counting and useless for tracking.
 *
 * hash(ip + user-agent + secret + calendar day) — so the same phone counts once
 * per day, the value rotates every midnight, and nothing can be reversed into
 * an identity or joined across days. No cookie, so no consent banner.
 */
export function visitorHash(params: {
  ip: string | null;
  userAgent: string | null;
  now?: Date;
}): string | null {
  const { ip, userAgent } = params;
  if (!ip && !userAgent) return null;

  const day = (params.now ?? new Date()).toISOString().slice(0, 10);
  const secret = process.env.ANALYTICS_SALT || "book-me-dev-salt";

  return createHash("sha256")
    .update(`${ip ?? ""}|${userAgent ?? ""}|${secret}|${day}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Obvious bots and link-preview fetchers. Instagram, WhatsApp and iMessage all
 * hit a shared link to build its preview card — counting those as visits would
 * inflate exactly the number this product is judged on.
 */
const BOT_PATTERN =
  /bot|crawler|spider|crawling|facebookexternalhit|whatsapp|telegram|slackbot|discordbot|preview|curl|wget|headless|lighthouse|pingdom|monitor/i;

export function isBot(userAgent: string | null): boolean {
  if (!userAgent) return true; // no UA at all is far more likely a script than a phone
  return BOT_PATTERN.test(userAgent);
}
