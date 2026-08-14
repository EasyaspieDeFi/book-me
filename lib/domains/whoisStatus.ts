/**
 * Reading a registry WHOIS response.
 *
 * Pure string handling, kept apart from the network call so the interesting
 * part — deciding what a response MEANS — is testable without hitting a
 * registry that rate-limits.
 *
 * This exists because guessing was wrong twice. DNS absence is not
 * availability: a registered-but-unconfigured domain has no nameservers and
 * looks identical to a free one. And a `whois` that stops at the TLD record
 * (macOS does not always follow the `refer:` line) tells you about the TLD, not
 * the domain. Only the registry's own server answers this question, and only
 * the specific phrases below are load-bearing.
 */

export type DomainState =
  /** Registered by someone, not expiring imminently. */
  | "REGISTERED"
  /** Lapsed. The owner can still reclaim it by paying a redemption fee. */
  | "REDEMPTION"
  /** Past redemption. Drops within days — this is the last warning. */
  | "PENDING_DELETE"
  /** Registerable right now, at standard price. */
  | "AVAILABLE"
  /** Registry-held. Buyable only by negotiation, usually four figures up. */
  | "PREMIUM"
  /** The response did not match anything known — treat as "do nothing". */
  | "UNKNOWN";

export type DomainStatus = {
  domain: string;
  state: DomainState;
  /** Registry expiry, when the response carries one. */
  expiresAt: Date | null;
  registrar: string | null;
  /** The raw EPP status codes, for the alert body. */
  statusCodes: string[];
};

function firstMatch(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match?.[1]?.trim() || null;
}

/**
 * Classifies a raw response from the registry's WHOIS server.
 *
 * Order matters. "premium" and "not found" are checked before the EPP status
 * codes because Identity Digital returns BOTH a premium notice and
 * "Domain not found" for a registry-held name — reading only the second line
 * would report a $10,000 domain as free.
 */
export function parseWhois(domain: string, raw: string): DomainStatus {
  const text = raw.toLowerCase();

  const statusCodes = [...raw.matchAll(/domain status:\s*([a-zA-Z]+)/gi)]
    .map((match) => match[1].trim())
    .filter(Boolean);

  const expiryRaw = firstMatch(raw, /registry expiry date:\s*(\S+)/i);
  const parsedExpiry = expiryRaw ? new Date(expiryRaw) : null;

  const base = {
    domain,
    expiresAt: parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry : null,
    registrar: firstMatch(raw, /^registrar:\s*(.+)$/im),
    statusCodes,
  };

  if (text.includes("premium domain is available")) {
    return { ...base, state: "PREMIUM" };
  }

  // Checked before the generic "no match", because a name in pendingDelete
  // still returns a full record and is the state worth waking someone for.
  const codes = statusCodes.map((code) => code.toLowerCase());
  if (codes.includes("pendingdelete")) return { ...base, state: "PENDING_DELETE" };
  if (codes.includes("redemptionperiod")) return { ...base, state: "REDEMPTION" };

  if (
    text.includes("domain not found") ||
    text.includes("no match for") ||
    /^\s*not found\b/m.test(text)
  ) {
    return { ...base, state: "AVAILABLE" };
  }

  if (/domain name:\s*\S/i.test(raw)) return { ...base, state: "REGISTERED" };

  return { ...base, state: "UNKNOWN" };
}

/**
 * Is this transition worth interrupting someone for?
 *
 * Deliberately conservative about UNKNOWN: a registry hiccup or a rate-limit
 * page must not fire "the domain is gone!" at 3am, so any transition involving
 * UNKNOWN is silent. The next successful poll reports the real state.
 */
export function isNotableTransition(from: DomainState | null, to: DomainState): boolean {
  if (from === to) return false;
  if (to === "UNKNOWN" || from === "UNKNOWN") return false;
  // First observation is context, not news.
  if (from === null) return false;
  return true;
}

/** One line of plain English for the alert subject. */
export function describeTransition(
  domain: string,
  from: DomainState | null,
  to: DomainState
): string {
  switch (to) {
    case "AVAILABLE":
      return `${domain} is AVAILABLE — register it now`;
    case "PENDING_DELETE":
      return `${domain} is in pendingDelete — it drops within days`;
    case "REDEMPTION":
      return `${domain} lapsed into redemption — the owner can still reclaim it`;
    case "PREMIUM":
      return `${domain} is now registry-premium — priced by negotiation`;
    case "REGISTERED":
      return from === "REDEMPTION"
        ? `${domain} was renewed by its owner — it is not going to drop`
        : `${domain} was registered by someone else — you missed it`;
    default:
      return `${domain} changed state`;
  }
}
