/**
 * Hostname parsing, shared by the registrar, DNS and routing layers.
 *
 * Pure and dependency-free on purpose: this runs in the proxy on every public
 * request, so it must not drag Prisma or the Stripe SDK into that bundle.
 */

/** Strips scheme, path, port, case and trailing dot. Never throws. */
export function normalizeHostname(input: string | null | undefined): string {
  return String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .split("/")[0]
    .split(":")[0]
    .replace(/\.$/, "");
}

export type HostnameCheck = { ok: true; hostname: string } | { ok: false; error: string };

/**
 * Validates a hostname the artist typed, before it costs an API call.
 *
 * The messages are written to be shown to the artist as-is — this is the field
 * they are typing into, not an internal boundary.
 */
export function validateHostname(input: string): HostnameCheck {
  const hostname = normalizeHostname(input);

  if (!hostname) return { ok: false, error: "Type a domain first." };
  if (hostname.length > 253) return { ok: false, error: "That domain is too long." };
  if (!hostname.includes(".")) {
    return { ok: false, error: "Include the ending too — like yourname.com." };
  }
  if (/[^a-z0-9.-]/.test(hostname)) {
    // Deliberately no punycode conversion. An artist who wants an IDN is better
    // served by a clear "not yet" than by us silently registering an xn-- name
    // they will not recognise on their own invoice.
    return { ok: false, error: "Letters, numbers and dashes only." };
  }
  if (hostname.includes("..")) return { ok: false, error: "That domain has an empty part." };
  if (hostname.split(".").some((label) => label.startsWith("-") || label.endsWith("-"))) {
    return { ok: false, error: "No part of a domain can start or end with a dash." };
  }
  if (hostname.split(".").some((label) => label.length > 63)) {
    return { ok: false, error: "One part of that domain is too long." };
  }

  return { ok: true, hostname };
}

/**
 * Two-label public suffixes we sell under.
 *
 * This is a hand-kept subset, not the Public Suffix List. The full list is
 * ~10k entries that change monthly, which is a dependency and a staleness
 * problem for the three places this is called. The failure mode of missing an
 * entry is contained: `registrableDomain("shop.co.uk")` would return "co.uk",
 * the availability lookup against the registry then fails, and the artist sees
 * "that domain isn't available" instead of buying the wrong name. Add entries
 * here when a TLD is worth supporting.
 */
const MULTI_LABEL_SUFFIXES = new Set([
  "co.uk", "org.uk", "me.uk", "ltd.uk", "plc.uk",
  "com.au", "net.au", "org.au",
  "co.nz", "co.za", "com.br", "com.mx", "co.jp", "co.in", "com.sg",
]);

/**
 * The part that actually gets registered.
 *
 * "www.lucyink.com" and "lucyink.com" are both bought as "lucyink.com" — a
 * subdomain is not a registrable unit, and charging someone for one would be
 * selling them nothing.
 */
export function registrableDomain(input: string): string {
  const hostname = normalizeHostname(input);
  const labels = hostname.split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");

  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_LABEL_SUFFIXES.has(lastTwo) && labels.length >= 3) {
    return labels.slice(-3).join(".");
  }
  return lastTwo;
}

/** True when the hostname is the registrable domain itself, not a subdomain. */
export function isApex(input: string): boolean {
  const hostname = normalizeHostname(input);
  return hostname !== "" && hostname === registrableDomain(hostname);
}

/**
 * The host the app itself answers on.
 *
 * Requests arriving on this host route normally; anything else is a candidate
 * custom domain. Derived from APP_URL so there is one source of truth for
 * "where does this deployment live", and so a preview deployment does not
 * mistake its own host for a customer's.
 */
export function appHostname(): string {
  return normalizeHostname(process.env.APP_URL) || "localhost";
}

/**
 * Where a custom domain's CNAME points.
 *
 * Separate from APP_URL because the two genuinely differ in production: the app
 * may sit behind a hostname that is not the one we want thousands of customer
 * CNAMEs pinned to. Falls back to the app host, which is correct for a
 * single-host deployment.
 */
export function canonicalTarget(): string {
  return normalizeHostname(process.env.DOMAIN_CNAME_TARGET) || appHostname();
}

/**
 * Hostnames nobody may buy through us.
 *
 * Our own is the one that matters: registering `book.me` inside the purchase
 * flow would create a CustomDomain row that shadows the whole app in the host
 * router. The rest are here so a typo cannot spend money on a name the registry
 * would never sell us anyway.
 */
export function isReservedHostname(input: string): boolean {
  const hostname = normalizeHostname(input);
  if (!hostname) return true;

  const reservedApexes = new Set([appHostname(), canonicalTarget(), "book.me", "localhost"]);
  if (reservedApexes.has(hostname)) return true;

  // A subdomain of ours is not for sale either — it is not registrable, and the
  // router would treat it as first-party.
  for (const reserved of reservedApexes) {
    if (reserved && hostname.endsWith(`.${reserved}`)) return true;
  }

  return hostname === "localhost" || hostname.endsWith(".localhost");
}
