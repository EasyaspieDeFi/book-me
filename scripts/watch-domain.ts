import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { whoisDomain } from "@/lib/domains/whoisClient";
import {
  describeTransition,
  isNotableTransition,
  parseWhois,
  type DomainState,
} from "@/lib/domains/whoisStatus";
import { RegistrantInput } from "@/lib/domains/registrant";

/**
 * Watches a domain and shouts when it changes hands.
 *
 *   npm run watch:domain -- booknow.me
 *
 * One poll per invocation; scheduling belongs to cron or launchd, not here, so
 * the cadence can be raised near a predicted drop without editing code.
 *
 * It answers three questions asked of it:
 *   - it became available     → alert, and optionally try to register it
 *   - the owner renewed it    → alert, stop hoping
 *   - someone else bought it  → alert, stop hoping
 *
 * **On winning a drop.** Do not rely on this. Expiring names of any quality are
 * caught within milliseconds by services running hundreds of registrar
 * accreditations in parallel; a cron job on a laptop wins only when nobody else
 * wants the name. Treat auto-buy as a free lottery ticket and place a real
 * backorder if the name actually matters.
 */

// Loaded exactly the way Next loads it, so .env.local still wins over .env —
// via createRequire because @next/env is CommonJS, and its named exports are
// not visible to an ESM import under `--conditions=react-server`.
const { loadEnvConfig } = createRequire(import.meta.url)("@next/env") as {
  loadEnvConfig: (dir: string) => unknown;
};
loadEnvConfig(process.cwd());

const STATE_PATH = process.env.DOMAIN_WATCH_STATE ?? ".domain-watch.json";

type WatchState = Record<string, { state: DomainState; seenAt: string }>;

function readState(): WatchState {
  try {
    return JSON.parse(readFileSync(STATE_PATH, "utf8")) as WatchState;
  } catch {
    // No file yet, or unreadable. A fresh start means the first poll is
    // recorded as context rather than fired as an alert.
    return {};
  }
}

function writeState(state: WatchState): void {
  mkdirSync(dirname(STATE_PATH) || ".", { recursive: true });
  writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

/**
 * Alerting, on its own Resend path.
 *
 * Deliberately NOT lib/email/send.ts: that is gated behind
 * BOOKING_EMAILS_ENABLED, which exists so a test run can never message a real
 * client. An ops alert must not be able to weaken that switch, and must still
 * fire when it is off.
 */
async function alert(subject: string, body: string): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  const to = process.env.ALERT_EMAIL_TO?.trim();
  const from = process.env.ALERT_EMAIL_FROM?.trim() ?? process.env.EMAIL_FROM?.trim();

  console.log(`\n${subject}\n${body}\n`);

  if (!key || !to || !from) {
    console.log("(no email sent — set RESEND_API_KEY, ALERT_EMAIL_TO, ALERT_EMAIL_FROM)");
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text: body }),
  });

  if (!response.ok) {
    console.error(`Resend refused the alert: ${response.status} ${await response.text()}`);
  }
}

/**
 * Attempts registration. Off unless explicitly switched on.
 *
 * Three separate gates have to be open — DOMAIN_WATCH_AUTOBUY here,
 * OPENSRS_ENABLE_REGISTRATION in the client, and real credentials. Spending
 * money from a cron job should take more than one careless environment
 * variable.
 */
async function tryBuy(domain: string): Promise<string> {
  if (process.env.DOMAIN_WATCH_AUTOBUY !== "1") {
    return "Auto-buy is off (set DOMAIN_WATCH_AUTOBUY=1). Register it by hand, fast.";
  }

  const rawContact = process.env.DOMAIN_WATCH_REGISTRANT;
  if (!rawContact) {
    return "Auto-buy is on but DOMAIN_WATCH_REGISTRANT is unset — cannot register without a WHOIS contact.";
  }

  const parsed = RegistrantInput.safeParse(JSON.parse(rawContact));
  if (!parsed.success) {
    return `Auto-buy blocked: DOMAIN_WATCH_REGISTRANT is invalid — ${parsed.error.issues[0].message}`;
  }

  const nameservers = (process.env.DOMAIN_WATCH_NAMESERVERS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (nameservers.length < 2) {
    return "Auto-buy blocked: set DOMAIN_WATCH_NAMESERVERS to two comma-separated nameservers.";
  }

  try {
    const { registerDomain } = await import("@/lib/registrar/opensrs");
    const result = await registerDomain({
      domain,
      years: 1,
      nameservers,
      registrant: { ...parsed.data, organizationName: parsed.data.organizationName || "" },
    });
    return `REGISTERED. Registrar reference ${result.registrarReference ?? "(none)"}, expires ${result.expiresAt.toISOString()}.`;
  } catch (error) {
    return `Registration attempt FAILED: ${error instanceof Error ? error.message : String(error)}`;
  }
}

async function main(): Promise<void> {
  const domain = process.argv[2]?.trim().toLowerCase();
  if (!domain) {
    console.error("Usage: npm run watch:domain -- booknow.me");
    process.exit(1);
  }

  const status = parseWhois(domain, await whoisDomain(domain));
  const state = readState();
  const previous = state[domain]?.state ?? null;

  const detail = [
    `state:      ${status.state}${previous ? ` (was ${previous})` : ""}`,
    status.registrar ? `registrar:  ${status.registrar}` : null,
    status.expiresAt ? `expires:    ${status.expiresAt.toISOString()}` : null,
    status.statusCodes.length ? `epp:        ${status.statusCodes.join(", ")}` : null,
    `checked:    ${new Date().toISOString()}`,
  ]
    .filter(Boolean)
    .join("\n");

  console.log(`${domain}\n${detail}`);

  if (isNotableTransition(previous, status.state)) {
    let body = detail;

    if (status.state === "AVAILABLE") {
      const outcome = await tryBuy(domain);
      body = `${detail}\n\nauto-buy:   ${outcome}`;
    }

    await alert(describeTransition(domain, previous, status.state), body);
  } else if (previous === null) {
    console.log("(first observation — recorded, not alerted)");
  }

  // UNKNOWN is not written: a rate-limit page or a registry blip would
  // otherwise overwrite a real state and turn the next good poll into a false
  // "it changed!" alert.
  if (status.state !== "UNKNOWN") {
    state[domain] = { state: status.state, seenAt: new Date().toISOString() };
    writeState(state);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
