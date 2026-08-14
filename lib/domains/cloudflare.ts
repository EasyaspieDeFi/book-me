import "server-only";
import { canonicalTarget, normalizeHostname, registrableDomain } from "./hostname";

/**
 * Cloudflare — DNS and TLS for purchased domains.
 *
 * Every domain we sell gets its own zone in our Cloudflare account, and every
 * hostname gets a *proxied* CNAME back at the app. The proxying is the point:
 * it is what makes Cloudflare terminate TLS for the customer's domain, so the
 * artist gets a certificate for lucyink.com without ever seeing the word
 * "certificate". An unproxied record would resolve and then fail the handshake,
 * which looks to the artist exactly like the product being broken.
 *
 * Every function returns a result object rather than throwing. These calls sit
 * in the middle of a paid fulfilment: the caller has already taken money and
 * needs to record *why* a step failed against the purchase, not unwind.
 */

const API = "https://api.cloudflare.com/client/v4";

type CloudflareResult<T> = ({ ok: true } & T) | { ok: false; error: string };

type CloudflarePayload = {
  success: boolean;
  errors?: Array<{ code: number; message: string }>;
  result?: any;
};

export function cloudflareIsConfigured(): boolean {
  return Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim() && process.env.CLOUDFLARE_ACCOUNT_ID?.trim());
}

async function request(
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<CloudflareResult<{ result: any }>> {
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token) return { ok: false, error: "DNS isn't set up yet (CLOUDFLARE_API_TOKEN)." };

  try {
    const response = await fetch(`${API}${path}`, {
      method: init?.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(10_000),
    });

    const payload = (await response.json()) as CloudflarePayload;
    if (!response.ok || !payload.success) {
      const message =
        payload.errors?.map((e) => e.message).join(", ") || `Cloudflare returned ${response.status}.`;
      return { ok: false, error: message };
    }

    return { ok: true, result: payload.result };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Cloudflare is unreachable." };
  }
}

/**
 * The nameservers we hand to the registrar at registration time.
 *
 * Cloudflare assigns a pair per zone, so the correct source is the zone-create
 * response — but the registration has to name them and, for a brand-new zone,
 * both calls happen seconds apart in the same fulfilment. Configured values are
 * used when set (they are stable per Cloudflare account), and the zone's own
 * pair wins when Cloudflare reports one.
 */
export function configuredNameservers(): string[] {
  return [process.env.CLOUDFLARE_NS_1, process.env.CLOUDFLARE_NS_2]
    .map((value) => normalizeHostname(value))
    .filter(Boolean);
}

/** Finds the zone for a hostname's registrable domain, if we already hold it. */
export async function findZone(
  hostname: string
): Promise<
  | CloudflareResult<{ zoneId: string; zoneName: string; nameservers: string[] }>
  | { ok: false; error: string; notFound: true }
> {
  const apex = registrableDomain(hostname);
  const response = await request(`/zones?name=${encodeURIComponent(apex)}`);
  if (!response.ok) return response;

  const zone = Array.isArray(response.result) ? response.result[0] : null;
  if (!zone?.id) {
    return { ok: false, error: `No Cloudflare zone for ${apex}.`, notFound: true };
  }

  return {
    ok: true,
    zoneId: zone.id,
    zoneName: zone.name,
    nameservers: readNameservers(zone),
  };
}

function readNameservers(zone: any): string[] {
  return Array.isArray(zone?.name_servers)
    ? zone.name_servers.filter((value: unknown): value is string => typeof value === "string")
    : [];
}

/** Creates the zone for a hostname's registrable domain. */
export async function createZone(
  hostname: string
): Promise<CloudflareResult<{ zoneId: string; zoneName: string; nameservers: string[] }>> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!accountId) return { ok: false, error: "DNS isn't set up yet (CLOUDFLARE_ACCOUNT_ID)." };

  const apex = registrableDomain(hostname);
  const response = await request("/zones", {
    method: "POST",
    body: {
      name: apex,
      account: { id: accountId },
      type: "full",
      // No jump_start: it scans the existing DNS and imports whatever it finds.
      // For a domain we just registered there is nothing to import, and for one
      // being moved in it would copy records pointing at the old host.
      jump_start: false,
    },
  });

  if (!response.ok) return response;

  return {
    ok: true,
    zoneId: response.result.id,
    zoneName: response.result.name ?? apex,
    nameservers: readNameservers(response.result),
  };
}

/** Finds the zone, creating it if we do not hold one yet. Idempotent. */
export async function ensureZone(
  hostname: string
): Promise<CloudflareResult<{ zoneId: string; zoneName: string; nameservers: string[] }>> {
  const existing = await findZone(hostname);
  if (existing.ok) return existing;

  // A real API failure (bad token, rate limit) must not be treated as "absent"
  // and answered by creating a duplicate zone.
  if (!("notFound" in existing)) return existing;

  return createZone(hostname);
}

/**
 * Points a hostname at the app.
 *
 * Upsert rather than create: fulfilment can be retried after a partial failure,
 * and a second CNAME for the same name is an error at Cloudflare rather than a
 * no-op. An apex gets the same treatment — Cloudflare's CNAME flattening makes
 * a CNAME legal at the zone root, which a conventional DNS host could not do.
 */
export async function upsertRecord(
  hostname: string,
  zoneId: string
): Promise<CloudflareResult<{ recordId: string }>> {
  const name = normalizeHostname(hostname);
  const body = {
    type: "CNAME",
    name,
    content: canonicalTarget(),
    ttl: 1, // "automatic"; ignored while proxied, and correct if ever unproxied
    proxied: true,
  };

  const existing = await request(
    `/zones/${zoneId}/dns_records?type=CNAME&name=${encodeURIComponent(name)}`
  );
  if (!existing.ok) return existing;

  const current = Array.isArray(existing.result) ? existing.result[0] : null;

  const written = current?.id
    ? await request(`/zones/${zoneId}/dns_records/${current.id}`, { method: "PATCH", body })
    : await request(`/zones/${zoneId}/dns_records`, { method: "POST", body });

  if (!written.ok) return written;

  return { ok: true, recordId: written.result?.id ?? current?.id };
}

/**
 * Everything a purchased hostname needs to resolve: a zone, and a record.
 *
 * Returns the zone's nameservers so the caller can pass them to the registrar —
 * for a freshly created zone these are the authoritative pair, and using the
 * configured fallback for a zone Cloudflare assigned a different pair to would
 * leave the domain resolving nowhere.
 */
export async function provisionHostname(
  hostname: string
): Promise<CloudflareResult<{ zoneId: string; recordId: string; nameservers: string[] }>> {
  const zone = await ensureZone(hostname);
  if (!zone.ok) return zone;

  const record = await upsertRecord(hostname, zone.zoneId);
  if (!record.ok) return record;

  const nameservers = zone.nameservers.length > 0 ? zone.nameservers : configuredNameservers();

  return { ok: true, zoneId: zone.zoneId, recordId: record.recordId, nameservers };
}
