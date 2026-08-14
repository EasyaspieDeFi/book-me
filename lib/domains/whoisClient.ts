import { Socket } from "node:net";

/**
 * A minimal WHOIS client.
 *
 * Speaking port 43 directly rather than shelling out to `whois`, because the
 * system binary is the thing that produced a wrong answer earlier: macOS did
 * not follow the `refer:` line from IANA, so it returned the record for the
 * `.me` TLD — Government of Montenegro, created 2007 — for every domain asked
 * about. That looks like data and is not.
 *
 * The protocol is trivial: connect, send the query and CRLF, read until the
 * server closes.
 */

function query(host: string, request: string, timeoutMs = 10_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    let data = "";

    socket.setTimeout(timeoutMs);
    socket.on("data", (chunk) => {
      data += chunk.toString("utf8");
    });
    socket.on("end", () => resolve(data));
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error(`WHOIS timed out talking to ${host}`));
    });
    socket.on("error", (error) => {
      socket.destroy();
      reject(error);
    });

    socket.connect(43, host, () => socket.write(`${request}\r\n`));
  });
}

const registryCache = new Map<string, string>();

/**
 * Which server is authoritative for this TLD, asked of IANA.
 *
 * Cached per process: the answer changes about never, and IANA does not need
 * one lookup per poll.
 */
export async function registryHostFor(domain: string): Promise<string> {
  const tld = domain.trim().toLowerCase().split(".").pop() ?? "";
  if (!tld) throw new Error(`Cannot determine the TLD of "${domain}".`);

  const cached = registryCache.get(tld);
  if (cached) return cached;

  const response = await query("whois.iana.org", tld);

  // IANA's own field is `whois:`. The `refer:` spelling appears in some system
  // whois clients' rendered output, not in the raw protocol response — reading
  // only for that is what made an earlier version of this fail on every TLD.
  //
  // `[^\S\r\n]*` rather than `\s*` is load-bearing: IANA returns an EMPTY
  // `whois:` line for some TLDs (.studio, .place, .ink), and `\s*` happily
  // crosses the newline to capture `status:` off the following line — which
  // then gets used as a hostname and fails DNS. An empty field has to fall
  // through to the convention below, not match.
  const host =
    response.match(/^whois:[^\S\r\n]*(\S+)[^\S\r\n]*$/im)?.[1] ??
    response.match(/^refer:[^\S\r\n]*(\S+)[^\S\r\n]*$/im)?.[1] ??
    // Almost every modern registry follows this convention; better a likely
    // host than refusing to check at all.
    `whois.nic.${tld}`;

  registryCache.set(tld, host);
  return host;
}

/** The registry's own answer about a domain. Never the TLD's record. */
export async function whoisDomain(domain: string): Promise<string> {
  const host = await registryHostFor(domain);
  return query(host, domain);
}
