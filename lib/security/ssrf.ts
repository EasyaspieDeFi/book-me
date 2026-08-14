import { BlockList, isIPv4, isIPv6 } from "node:net";
import { lookup as dnsLookup } from "node:dns";
import type { LookupFunction } from "node:net";

/**
 * Guards for fetching a URL that a user supplied.
 *
 * The moment an artist can paste a link and have us retrieve it, our server
 * becomes a request proxy for anyone with an account. The prize is the cloud
 * metadata endpoint — 169.254.169.254 hands out IAM credentials to anything on
 * the box that asks — but the whole private network is reachable the same way:
 * an internal admin panel on 10.x, a Postgres port, another tenant's service.
 *
 * Three things have to be true, and the third is the one that is usually
 * missed:
 *
 *  1. The scheme is http or https. Otherwise file:// reads the disk.
 *  2. The address it resolves to is publicly routable.
 *  3. The socket actually connects to the address we checked.
 *
 * (3) is why this module pins the lookup instead of resolving, validating, and
 * then calling fetch. Between those two steps the attacker controls DNS and can
 * answer the second query with 127.0.0.1 — the check passes, the connection
 * goes somewhere else. Handing a validating `lookup` to the request means the
 * only addresses the connector can ever see are ones that passed.
 */

/**
 * Everything that is not a normal public host.
 *
 * Worth noting two entries that are easy to leave out. 100.64.0.0/10 is
 * carrier-grade NAT, which is also the range Tailscale uses — on this machine
 * that is a live private network, not a theoretical one. And 0.0.0.0/8 matters
 * because on Linux 0.0.0.0 routes to localhost, which makes it a loopback
 * bypass that looks like nothing at all.
 */
function buildBlockList(): BlockList {
  const list = new BlockList();

  list.addSubnet("0.0.0.0", 8, "ipv4"); // "this network"; 0.0.0.0 hits localhost
  list.addSubnet("10.0.0.0", 8, "ipv4"); // private
  list.addSubnet("100.64.0.0", 10, "ipv4"); // CGNAT — and Tailscale
  list.addSubnet("127.0.0.0", 8, "ipv4"); // loopback
  list.addSubnet("169.254.0.0", 16, "ipv4"); // link-local — cloud metadata
  list.addSubnet("172.16.0.0", 12, "ipv4"); // private
  list.addSubnet("192.0.0.0", 24, "ipv4"); // IETF protocol assignments
  list.addSubnet("192.0.2.0", 24, "ipv4"); // TEST-NET-1
  list.addSubnet("192.88.99.0", 24, "ipv4"); // 6to4 relay anycast
  list.addSubnet("192.168.0.0", 16, "ipv4"); // private
  list.addSubnet("198.18.0.0", 15, "ipv4"); // benchmarking
  list.addSubnet("198.51.100.0", 24, "ipv4"); // TEST-NET-2
  list.addSubnet("203.0.113.0", 24, "ipv4"); // TEST-NET-3
  list.addSubnet("224.0.0.0", 4, "ipv4"); // multicast
  list.addSubnet("240.0.0.0", 4, "ipv4"); // reserved, incl. broadcast

  list.addAddress("::", "ipv6"); // unspecified
  list.addAddress("::1", "ipv6"); // loopback
  list.addSubnet("100::", 64, "ipv6"); // discard-only
  list.addSubnet("2001:db8::", 32, "ipv6"); // documentation
  list.addSubnet("fc00::", 7, "ipv6"); // unique local
  list.addSubnet("fe80::", 10, "ipv6"); // link-local
  list.addSubnet("ff00::", 8, "ipv6"); // multicast

  return list;
}

const BLOCKED = buildBlockList();

/**
 * Pulls the IPv4 address out of the v6 forms that carry one.
 *
 * ::ffff:127.0.0.1 is loopback wearing a v6 hat, and a v6-only block list says
 * nothing about it. 6to4 (2002::/16) and NAT64 (64:ff9b::/96) embed a v4
 * address the same way. Each is a way to write a forbidden v4 address in a
 * form that a naive check reads as an unremarkable v6 one.
 */
export function embeddedIPv4(address: string): string | null {
  const lower = address.toLowerCase();

  // ::ffff:1.2.3.4 and ::ffff:0:1.2.3.4 — dotted tail, the common encoding.
  const dotted = lower.match(/^(?:::ffff:(?:0:)?)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted && isIPv4(dotted[1])) return dotted[1];

  const groups = expandIPv6(lower);
  if (!groups) return null;

  const toV4 = (hi: number, lo: number) =>
    `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;

  // ::ffff:xxxx:xxxx — hex encoding of the same mapped range.
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (mapped) return toV4(groups[6], groups[7]);

  // 2002:V4:V4::/16 — 6to4.
  if (groups[0] === 0x2002) return toV4(groups[1], groups[2]);

  // 64:ff9b::V4:V4 — NAT64 well-known prefix.
  if (groups[0] === 0x0064 && groups[1] === 0xff9b) return toV4(groups[6], groups[7]);

  return null;
}

/** Expands an IPv6 address to its eight 16-bit groups, or null if unparseable. */
function expandIPv6(address: string): number[] | null {
  let text = address;

  // A dotted tail (::ffff:1.2.3.4) becomes two hex groups so the rest is uniform.
  const tail = text.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) {
    if (!isIPv4(tail[1])) return null;
    const [a, b, c, d] = tail[1].split(".").map(Number);
    text = text.slice(0, -tail[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;

  const parse = (part: string) => (part ? part.split(":").map((g) => parseInt(g, 16)) : []);
  const head = parse(halves[0]);
  const rest = halves.length === 2 ? parse(halves[1]) : [];

  const groups =
    halves.length === 2
      ? [...head, ...Array(Math.max(0, 8 - head.length - rest.length)).fill(0), ...rest]
      : head;

  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) {
    return null;
  }
  return groups;
}

/** Whether this address must not be connected to. Unparseable counts as blocked. */
export function isBlockedAddress(address: string): boolean {
  if (isIPv4(address)) return BLOCKED.check(address, "ipv4");

  if (isIPv6(address)) {
    const v4 = embeddedIPv4(address);
    // Check the embedded address on its own terms; ::ffff:127.0.0.1 is loopback
    // however it is spelled.
    if (v4 && BLOCKED.check(v4, "ipv4")) return true;
    return BLOCKED.check(address, "ipv6");
  }

  // Not an IP literal at all — nothing here can vouch for it.
  return true;
}

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

/**
 * Parses and vets the URL itself, before any network access.
 *
 * Embedded credentials are refused rather than stripped: `https://user:pass@h/`
 * is overwhelmingly either an attempt to confuse the parser about which host is
 * the real one, or a secret the artist did not mean to hand us.
 */
export function parseFetchableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new BlockedUrlError("That doesn't look like a link.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError("Only http and https links work here.");
  }
  if (url.username || url.password) {
    throw new BlockedUrlError("Links with a username or password in them aren't accepted.");
  }
  if (!url.hostname) {
    throw new BlockedUrlError("That link has no site in it.");
  }

  // A bare IP that is already known-bad can be refused without a DNS round trip.
  // Hostnames still have to go through the pinned lookup below.
  const bare = url.hostname.replace(/^\[|\]$/g, "");
  if ((isIPv4(bare) || isIPv6(bare)) && isBlockedAddress(bare)) {
    throw new BlockedUrlError("That link points somewhere private.");
  }

  return url;
}

/**
 * A DNS lookup that only ever yields publicly routable addresses.
 *
 * Passed to the request so the connector cannot reach an address this did not
 * approve — which is what shuts the rebinding window. `verbatim` keeps the
 * resolver's own ordering rather than re-sorting v4 ahead of v6; we are
 * filtering the set, not choosing from it.
 */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);

    const list = Array.isArray(addresses) ? addresses : [addresses];
    const safe = list.filter((entry) => !isBlockedAddress(entry.address));

    if (safe.length === 0) {
      return callback(new BlockedUrlError("That link points somewhere private."), "", 0);
    }

    // `options.all` decides the shape the caller expects, not what we checked.
    if (options && typeof options === "object" && options.all) {
      return callback(null, safe as never, 0 as never);
    }
    return callback(null, safe[0].address, safe[0].family);
  });
};
