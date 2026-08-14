import "server-only";
import { createHash } from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { registrableDomain, validateHostname } from "@/lib/domains/hostname";

/**
 * OpenSRS (Tucows) — the registrar we resell through.
 *
 * We hold the reseller account, which is what makes buying a domain a single
 * step inside the app: the artist never sees a registrar, never makes a second
 * account, and never has to copy nameservers between two dashboards. It also
 * means every call here spends OUR money at the registry, so `register()` is
 * the one function in this codebase that cannot be retried casually.
 *
 * The API is XML over HTTPS on port 55443, authenticated by a double-MD5
 * signature of the request body. MD5 is the registrar's choice, not ours — it
 * is a shared-secret signature over a TLS channel rather than a password hash,
 * so its collision weakness is not the relevant property, but it is worth
 * knowing that this is the one place in the codebase using it.
 *
 * Ported from Staging-Totsuka's lib/opensrs/client.ts. Transfers-in are
 * deliberately not carried over — that flow has its own spec and its own
 * failure modes, and it is not what this feature is for.
 */

export type RegistrantContact = {
  firstName: string;
  lastName: string;
  organizationName: string;
  email: string;
  phone: string;
  address1: string;
  address2?: string | null;
  city: string;
  stateOrProvince: string;
  postalCode: string;
  countryCode: string;
};

export type AvailabilityResult = {
  domain: string;
  status: "available" | "taken" | "unknown";
  message: string;
};

export type QuoteResult = {
  domain: string;
  years: number;
  currency: string;
  subtotalCents: number;
  icannFeeCents: number;
  totalCents: number;
  /** "fallback" means the registrar did not price it and env defaults were used. */
  source: "opensrs" | "fallback";
};

export type RegisterResult = {
  domain: string;
  registrarReference: string | null;
  expiresAt: Date;
};

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

function endpoint(): string {
  // OT&E is the registrar's sandbox: same API, no money, no real registrations.
  // Default is `ote`, so a deployment that forgets to set this cannot
  // accidentally buy anything.
  const env = (process.env.OPENSRS_ENV || "ote").toLowerCase().trim();
  const host = env === "live" ? "rr-n1-tor.opensrs.net" : "horizon.opensrs.net";
  return `https://${host}:55443/`;
}

export function openSrsIsConfigured(): boolean {
  return Boolean(process.env.OPENSRS_USERNAME?.trim() && process.env.OPENSRS_API_KEY?.trim());
}

function credentials(): { username: string; apiKey: string } {
  const username = process.env.OPENSRS_USERNAME?.trim() ?? "";
  const apiKey = process.env.OPENSRS_API_KEY?.trim() ?? "";
  if (!username || !apiKey) {
    throw new Error("Domains aren't set up yet (OPENSRS_USERNAME, OPENSRS_API_KEY).");
  }
  return { username, apiKey };
}

function md5(input: string): string {
  return createHash("md5").update(input, "utf8").digest("hex");
}

/** The registrar's scheme: md5( md5(body + key) + key ). */
function sign(body: string, apiKey: string): string {
  return md5(md5(body + apiKey) + apiKey);
}

function esc(text: string): string {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function envelope(action: string, attributes: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="no"?>` +
    `<!DOCTYPE OPS_envelope SYSTEM "ops.dtd">` +
    `<OPS_envelope>` +
    `<header><version>0.9</version></header>` +
    `<body><data_block><dt_assoc>` +
    `<item key="protocol">XCP</item>` +
    `<item key="action">${action}</item>` +
    `<item key="object">domain</item>` +
    `<item key="attributes"><dt_assoc>${attributes}</dt_assoc></item>` +
    `</dt_assoc></data_block></body>` +
    `</OPS_envelope>`
  );
}

type OpenSrsResponse = {
  isSuccess: boolean;
  responseText?: string;
  attributes: Record<string, unknown>;
};

/**
 * Flattens OpenSRS's `<item key="…">` association lists into a plain object.
 * dt_assoc becomes an object, dt_array becomes an array, everything else is the
 * text node.
 */
function readItems(items: unknown): Record<string, unknown> {
  const list = Array.isArray(items) ? items : items ? [items] : [];
  const out: Record<string, unknown> = {};

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const node = item as Record<string, any>;
    const key = node["@_key"];
    if (!key) continue;

    out[String(key)] = node.dt_assoc
      ? readItems(node.dt_assoc.item)
      : node.dt_array
        ? (Array.isArray(node.dt_array.item) ? node.dt_array.item : [node.dt_array.item]).map(
            (value: any) => (typeof value === "string" ? value : (value?.["#text"] ?? value))
          )
        : (node["#text"] ?? "");
  }

  return out;
}

async function call(action: string, attributes: string): Promise<OpenSrsResponse> {
  const { username, apiKey } = credentials();
  const body = envelope(action, attributes);

  // The registrar is occasionally slow and this sits inside a page render; a
  // hung socket must not hold a request open indefinitely.
  const response = await fetch(endpoint(), {
    method: "POST",
    headers: {
      "content-type": "text/xml",
      "x-username": username,
      "x-signature": sign(body, apiKey),
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });

  const text = await response.text();
  const parsed = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" }).parse(text);
  const top = readItems(parsed?.OPS_envelope?.body?.data_block?.dt_assoc?.item);

  const isSuccess = String(top.is_success ?? "") === "1";
  const responseText = typeof top.response_text === "string" ? top.response_text : undefined;

  if (!response.ok) {
    throw new Error(responseText || `The registrar returned HTTP ${response.status}.`);
  }

  return {
    isSuccess,
    responseText,
    attributes: (top.attributes as Record<string, unknown>) ?? {},
  };
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

/**
 * Is this domain buyable right now?
 *
 * `noCache` is on for the checkout path: the registrar's cached answer is fine
 * for a search-as-you-type list, and not fine immediately before we take
 * somebody's money for a name that may have been bought thirty seconds ago.
 */
export async function checkAvailability(
  input: string,
  options?: { noCache?: boolean }
): Promise<AvailabilityResult> {
  const validated = validateHostname(input);
  if (!validated.ok) return { domain: input, status: "unknown", message: validated.error };

  const domain = registrableDomain(validated.hostname);
  const response = await call(
    "lookup",
    `<item key="domain">${esc(domain)}</item>` +
      `<item key="no_cache">${options?.noCache ? "1" : "0"}</item>`
  );

  const status = String(response.attributes.status ?? "")
    .toLowerCase()
    .trim();

  if (status === "available") return { domain, status: "available", message: "Available." };
  if (status === "taken") return { domain, status: "taken", message: "Already taken." };

  return {
    domain,
    status: "unknown",
    message: response.responseText || "Couldn't check that one right now.",
  };
}

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

function readMoneyCents(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 100);
  if (typeof value !== "string") return null;
  const numeric = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : null;
}

/**
 * Registry price when OpenSRS declines to quote.
 *
 * A missing price must not become a free domain: without this the total would
 * be 0 and we would register at our own expense. The defaults are set above
 * typical .com wholesale so the failure mode is "we overcharged slightly and
 * refund", not "we paid for a stranger's domain".
 */
function fallbackQuote(years: number): { subtotalCents: number; icannFeeCents: number } {
  const subtotal = Number(process.env.OPENSRS_FALLBACK_SUBTOTAL_CENTS || "1499");
  const icann = Number(process.env.OPENSRS_FALLBACK_ICANN_FEE_CENTS || "18");
  return {
    subtotalCents: (Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal)) : 1499) * years,
    icannFeeCents: (Number.isFinite(icann) ? Math.max(0, Math.round(icann)) : 18) * years,
  };
}

function clampYears(years: number): number {
  return Math.max(1, Math.min(10, Math.trunc(years || 1)));
}

/** Wholesale cost of registering `domain` for `years`. Never throws. */
export async function getQuote(input: string, years = 1): Promise<QuoteResult> {
  const validated = validateHostname(input);
  if (!validated.ok) throw new Error(validated.error);

  const domain = registrableDomain(validated.hostname);
  const period = clampYears(years);

  const priced = (
    subtotalCents: number,
    icannFeeCents: number,
    source: QuoteResult["source"]
  ): QuoteResult => ({
    domain,
    years: period,
    currency: "USD",
    subtotalCents,
    icannFeeCents,
    totalCents: subtotalCents + icannFeeCents,
    source,
  });

  try {
    const response = await call(
      "get_price",
      `<item key="domain">${esc(domain)}</item>` +
        `<item key="reg_type">new</item>` +
        `<item key="period">${period}</item>`
    );

    const attributes = response.attributes;
    const total = readMoneyCents(attributes.total ?? attributes.price);
    const icann = readMoneyCents(attributes.icann_fee) ?? 0;

    // The registrar reports a total that already includes the ICANN fee, so the
    // subtotal is the remainder — not a second charge on top.
    if (total !== null && total > 0) {
      return priced(Math.max(0, total - icann), icann, "opensrs");
    }

    const fallback = fallbackQuote(period);
    return priced(fallback.subtotalCents, fallback.icannFeeCents, "fallback");
  } catch {
    const fallback = fallbackQuote(period);
    return priced(fallback.subtotalCents, fallback.icannFeeCents, "fallback");
  }
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

function contactBlock(contact: RegistrantContact): string {
  return (
    `<dt_assoc>` +
    `<item key="first_name">${esc(contact.firstName)}</item>` +
    `<item key="last_name">${esc(contact.lastName)}</item>` +
    `<item key="org_name">${esc(contact.organizationName)}</item>` +
    `<item key="address1">${esc(contact.address1)}</item>` +
    `<item key="address2">${esc(contact.address2 ?? "")}</item>` +
    `<item key="city">${esc(contact.city)}</item>` +
    `<item key="state">${esc(contact.stateOrProvince)}</item>` +
    `<item key="postal_code">${esc(contact.postalCode)}</item>` +
    `<item key="country">${esc(contact.countryCode.toUpperCase())}</item>` +
    `<item key="phone">${esc(contact.phone)}</item>` +
    `<item key="email">${esc(contact.email.toLowerCase())}</item>` +
    `</dt_assoc>`
  );
}

/**
 * Registration is opt-in per deployment.
 *
 * Deliberately opt-IN. A staging box pointed at live credentials would
 * otherwise register real domains with real money on the first webhook, and
 * nothing about redeploying undoes that. Set OPENSRS_ENABLE_REGISTRATION=1 only
 * where charging is intended.
 */
export function registrationIsEnabled(): boolean {
  return String(process.env.OPENSRS_ENABLE_REGISTRATION || "").trim() === "1";
}

/**
 * Buy the domain. Spends real money when OPENSRS_ENV=live.
 *
 * WHOIS privacy is on: the registrant is an individual artist, and their home
 * address is what would otherwise be published. The nameservers are ours, so
 * the domain resolves at Cloudflare from the moment the registry propagates.
 */
export async function registerDomain(input: {
  domain: string;
  years?: number;
  nameservers: string[];
  registrant: RegistrantContact;
}): Promise<RegisterResult> {
  const validated = validateHostname(input.domain);
  if (!validated.ok) throw new Error(validated.error);

  if (!registrationIsEnabled()) {
    throw new Error("Domain registration is switched off for this deployment.");
  }
  if (input.nameservers.length < 2) {
    throw new Error("Two nameservers are required to register a domain.");
  }

  const domain = registrableDomain(validated.hostname);
  const years = clampYears(input.years ?? 1);
  const contact = contactBlock(input.registrant);

  const nameservers =
    `<dt_array>` +
    input.nameservers
      .slice(0, 13)
      .map((value) => `<item>${esc(value.trim().toLowerCase().replace(/\.$/, ""))}</item>`)
      .join("") +
    `</dt_array>`;

  const response = await call(
    "sw_register",
    `<item key="domain">${esc(domain)}</item>` +
      `<item key="reg_type">new</item>` +
      `<item key="period">${years}</item>` +
      `<item key="f_whois_privacy">1</item>` +
      `<item key="reg_username">${esc(process.env.OPENSRS_RESELLER_USERNAME || "bookme")}</item>` +
      `<item key="custom_nameservers">1</item>` +
      `<item key="nameserver_list">${nameservers}</item>` +
      `<item key="contact_set"><dt_assoc>` +
      `<item key="owner">${contact}</item>` +
      `<item key="admin">${contact}</item>` +
      `<item key="billing">${contact}</item>` +
      `<item key="tech">${contact}</item>` +
      `</dt_assoc></item>`
  );

  if (!response.isSuccess) {
    throw new Error(response.responseText || "The registrar refused the registration.");
  }

  return {
    domain,
    registrarReference: readReference(response.attributes),
    // The registry is authoritative on the expiry date; the computed date is
    // only so the row is never null. Renewal reads the registrar, not this.
    expiresAt: readExpiry(response.attributes) ?? new Date(Date.now() + years * 365 * 86_400_000),
  };
}

function readReference(attributes: Record<string, unknown>): string | null {
  for (const value of [attributes.order_id, attributes.id, attributes.transaction_id]) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function readExpiry(attributes: Record<string, unknown>): Date | null {
  for (const value of [attributes.expiry, attributes.expiration_date, attributes.registration_expiration_date]) {
    if (typeof value !== "string" || !value.trim()) continue;
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}
