import { readFileSync } from "node:fs";
import { whoisDomain } from "@/lib/domains/whoisClient";
import { parseWhois, type DomainState } from "@/lib/domains/whoisStatus";

/**
 * Bulk availability check, straight from the registries.
 *
 *   npm run domains -- pencilme.in bookedsolid.com
 *   npm run domains -- --file candidates.txt
 *
 * Exists because every cheaper signal lies. DNS absence is not availability —
 * a registered-but-unconfigured name has no nameservers and looks exactly like
 * a free one. And a registry-held premium name answers "Domain not found"
 * alongside its premium notice, so reading for the obvious phrase prices a
 * four-figure domain at twenty dollars. Only `whoisStatus.parseWhois` gets
 * this right, and this script is the batch front end for it.
 *
 * Throttled on purpose: registry WHOIS servers rate-limit, and a burst gets you
 * temporary blocks and a screenful of UNKNOWN — which is indistinguishable from
 * useful output if you are not paying attention.
 */

// Tuned down from 3/250ms after registry servers started resetting the
// connection mid-sweep. Registries rate-limit per source IP, and a reset is
// reported as UNKNOWN — which looks like a result and is not one.
const CONCURRENCY = 2;
const DELAY_MS = 700;
/** One retry, after a longer pause, before calling a lookup failed. */
const RETRY_PAUSE_MS = 2_500;

const ORDER: DomainState[] = [
  "AVAILABLE",
  "PREMIUM",
  "PENDING_DELETE",
  "REDEMPTION",
  "REGISTERED",
  "UNKNOWN",
];

const MARK: Record<DomainState, string> = {
  AVAILABLE: "FREE    ",
  PREMIUM: "PREMIUM ",
  PENDING_DELETE: "DROPPING",
  REDEMPTION: "LAPSED  ",
  REGISTERED: "taken   ",
  UNKNOWN: "?       ",
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function check(
  domain: string,
  attempt = 1
): Promise<{ domain: string; state: DomainState; note: string }> {
  try {
    const status = parseWhois(domain, await whoisDomain(domain));

    // An empty or truncated read is a throttle, not an answer — retry it rather
    // than reporting UNKNOWN for a name that might be free.
    if (status.state === "UNKNOWN" && attempt === 1) {
      await sleep(RETRY_PAUSE_MS);
      return check(domain, 2);
    }

    const note =
      status.state === "REDEMPTION" || status.state === "PENDING_DELETE"
        ? `expired ${status.expiresAt?.toISOString().slice(0, 10) ?? "?"} — may drop`
        : "";
    return { domain, state: status.state, note };
  } catch (error) {
    if (attempt === 1) {
      await sleep(RETRY_PAUSE_MS);
      return check(domain, 2);
    }
    // A refusal is not an answer. Reported as UNKNOWN so it is never mistaken
    // for "available".
    return {
      domain,
      state: "UNKNOWN",
      note: error instanceof Error ? error.message.slice(0, 60) : "lookup failed",
    };
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const fileFlag = args.indexOf("--file");

  const domains = (
    fileFlag >= 0
      ? readFileSync(args[fileFlag + 1], "utf8").split("\n")
      : args
  )
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line && !line.startsWith("#"));

  if (domains.length === 0) {
    console.error("Usage: npm run domains -- example.com [more...]   |   -- --file list.txt");
    process.exit(1);
  }

  const results: Awaited<ReturnType<typeof check>>[] = [];
  for (let i = 0; i < domains.length; i += CONCURRENCY) {
    const batch = domains.slice(i, i + CONCURRENCY);
    results.push(...(await Promise.all(batch.map(check))));
    if (i + CONCURRENCY < domains.length) await sleep(DELAY_MS);
    process.stderr.write(`\r  checked ${Math.min(i + CONCURRENCY, domains.length)}/${domains.length}`);
  }
  process.stderr.write("\r\x1b[K");

  results.sort(
    (a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.domain.localeCompare(b.domain)
  );

  for (const result of results) {
    console.log(`${MARK[result.state]} ${result.domain.padEnd(24)} ${result.note}`);
  }

  const free = results.filter((r) => r.state === "AVAILABLE").length;
  const unknown = results.filter((r) => r.state === "UNKNOWN").length;
  console.log(
    `\n${free} available of ${results.length}` +
      (unknown > 0 ? ` — ${unknown} UNKNOWN, re-run those (probably rate-limited)` : "")
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
