import { createRequire } from "node:module";

const { loadEnvConfig } = createRequire(import.meta.url)("@next/env") as {
  loadEnvConfig: (dir: string) => unknown;
};
loadEnvConfig(process.cwd());

/**
 * SMS preflight.
 *
 *   npm run sms:check
 *
 * Answers the one question you cannot answer by reading the env file: which
 * Twilio account are these credentials actually going to send from?
 *
 * The failure this exists to catch is book-me sending on the Totsuka parent
 * account. That mistake is invisible until the first message — the code works,
 * the text arrives — and by then the usage, the logs and the A2P campaign are
 * mixed together on the wrong account.
 */

const API = "https://api.twilio.com/2010-04-01";

type Account = {
  sid: string;
  friendly_name: string;
  status: string;
  type: string;
  owner_account_sid: string;
};

type IncomingNumber = { phone_number: string; capabilities?: { sms?: boolean } };

function authHeader(): { header: string; describe: string } | null {
  const keySid = process.env.TWILIO_API_KEY_SID?.trim();
  const keySecret = process.env.TWILIO_API_KEY_SECRET?.trim();
  if (keySid && keySecret) {
    return {
      header: Buffer.from(`${keySid}:${keySecret}`).toString("base64"),
      describe: `API Key ${keySid.slice(0, 8)}…`,
    };
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (accountSid && authToken) {
    return {
      header: Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      describe: "account Auth Token (an API Key would be safer)",
    };
  }

  return null;
}

async function get<T>(path: string, header: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    headers: { authorization: `Basic ${header}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${(await response.text()).slice(0, 300)}`);
  }
  return (await response.json()) as T;
}

async function main(): Promise<void> {
  const account = process.env.TWILIO_ACCOUNT_SID?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  const auth = authHeader();

  console.log(`sending enabled:  ${process.env.BOOKING_SMS_ENABLED === "1" ? "yes" : "NO (BOOKING_SMS_ENABLED is not 1)"}`);

  if (!account || !auth) {
    console.error("\nNot configured. Set TWILIO_ACCOUNT_SID and either");
    console.error("TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET, or TWILIO_AUTH_TOKEN.");
    process.exit(1);
  }

  console.log(`authenticating:   ${auth.describe}`);

  const details = await get<Account>(`/Accounts/${account}.json`, auth.header);
  const isSubaccount = details.owner_account_sid !== details.sid;

  console.log(`sending account:  ${details.friendly_name} (${details.sid})`);
  console.log(`  status:         ${details.status}`);
  console.log(`  type:           ${details.type}`);
  console.log(`  subaccount:     ${isSubaccount ? `yes — owned by ${details.owner_account_sid}` : "NO"}`);

  if (!isSubaccount) {
    console.log(
      "\n  ⚠  This is a top-level account, not a subaccount. book-me's messaging" +
        "\n     should sit on its own subaccount so its usage, logs and A2P campaign" +
        "\n     stay separate from the rest of the company's."
    );
  }

  if (details.status !== "active") {
    console.log(`\n  ⚠  Account status is "${details.status}" — sending will fail.`);
  }

  // A number owned by a different account is the other half of the same
  // mistake: right credentials, wrong sender.
  const numbers = await get<{ incoming_phone_numbers: IncomingNumber[] }>(
    `/Accounts/${account}/IncomingPhoneNumbers.json?PageSize=50`,
    auth.header
  );
  const owned = numbers.incoming_phone_numbers.map((n) => n.phone_number);

  console.log(`\nfrom number:      ${from ?? "(unset)"}`);
  if (!from) {
    console.log("  ⚠  TWILIO_FROM_NUMBER is unset.");
  } else if (owned.includes(from)) {
    console.log("  owned by this account ✓");
  } else {
    console.log(
      `  ⚠  NOT owned by this account. Numbers here: ${owned.join(", ") || "(none)"}`
    );
  }

  // Which US registration path applies is decided by the number type, and the
  // two differ by weeks. Worth stating plainly rather than discovering when
  // messages start getting filtered.
  if (from) {
    console.log(
      isTollFree(from)
        ? "  type:           toll-free — needs Toll-Free Verification (days)"
        : "  type:           10-digit long code — needs A2P 10DLC brand + campaign (weeks)"
    );
  }
}

/** US toll-free prefixes. Determines the verification path, not the capability. */
function isTollFree(e164: string): boolean {
  return /^\+1(800|833|844|855|866|877|888)/.test(e164);
}

main().catch((error) => {
  console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
