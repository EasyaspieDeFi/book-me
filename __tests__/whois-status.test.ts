import { describe, expect, it } from "vitest";
import {
  describeTransition,
  isNotableTransition,
  parseWhois,
} from "@/lib/domains/whoisStatus";

/**
 * Fixtures are trimmed from real whois.nic.me responses. The exact wording is
 * the contract here — every classification below hangs off a specific phrase,
 * and paraphrasing them in a test would stop the test from protecting anything.
 */

const REDEMPTION = `
Domain Name: booknow.me
Registry Domain ID: REDACTED
Updated Date: 2026-08-12T02:29:33Z
Creation Date: 2025-06-11T04:24:49Z
Registry Expiry Date: 2026-06-11T04:24:49Z
Registrar: West263 International Limited
Domain Status: redemptionPeriod https://icann.org/epp#redemptionPeriod
`;

const AVAILABLE = `
Domain not found.
>>> Last update of WHOIS database: 2026-08-14T01:00:00Z <<<
`;

// Identity Digital returns BOTH lines for a registry-held premium name.
const PREMIUM = `
This premium domain is available for purchase. To register the domain, please contact premium@identity.digital.
Domain not found.
`;

const REGISTERED = `
Domain Name: example.me
Registry Expiry Date: 2027-01-01T00:00:00Z
Registrar: Some Registrar, Inc.
Domain Status: clientTransferProhibited https://icann.org/epp#clientTransferProhibited
`;

const PENDING_DELETE = `
Domain Name: booknow.me
Registry Expiry Date: 2026-06-11T04:24:49Z
Registrar: West263 International Limited
Domain Status: pendingDelete https://icann.org/epp#pendingDelete
`;

describe("parseWhois", () => {
  it("reads a lapsed domain as redemption, with its registrar and expiry", () => {
    const status = parseWhois("booknow.me", REDEMPTION);
    expect(status.state).toBe("REDEMPTION");
    expect(status.registrar).toBe("West263 International Limited");
    expect(status.expiresAt?.toISOString()).toBe("2026-06-11T04:24:49.000Z");
    expect(status.statusCodes).toEqual(["redemptionPeriod"]);
  });

  it("reads pendingDelete, the last state before a drop", () => {
    expect(parseWhois("booknow.me", PENDING_DELETE).state).toBe("PENDING_DELETE");
  });

  it("reads a free domain as available", () => {
    expect(parseWhois("penciled.me", AVAILABLE).state).toBe("AVAILABLE");
  });

  it("does NOT report a registry-premium domain as available", () => {
    // The trap: the response says "Domain not found" too. Reading only that
    // line would price a four-figure domain at twenty dollars.
    expect(parseWhois("hold.me", PREMIUM).state).toBe("PREMIUM");
  });

  it("reads an ordinary registered domain", () => {
    expect(parseWhois("example.me", REGISTERED).state).toBe("REGISTERED");
  });

  it("returns UNKNOWN for junk rather than guessing", () => {
    // A rate-limit page or a truncated read must not be mistaken for an answer.
    expect(parseWhois("booknow.me", "").state).toBe("UNKNOWN");
    expect(parseWhois("booknow.me", "Query rate exceeded. Try later.").state).toBe("UNKNOWN");
  });

  it("does not mistake the TLD's own record for the domain's", () => {
    // This is what a whois client returns when it fails to follow the referral:
    // the record for .me itself. It has no "Domain Name:" line, so it must not
    // read as REGISTERED.
    const tldRecord = `
domain:       ME
organisation: Government of Montenegro
contact:      administrative
whois:        whois.nic.me
`;
    expect(parseWhois("booknow.me", tldRecord).state).toBe("UNKNOWN");
  });
});

describe("isNotableTransition", () => {
  it("stays quiet on the first observation", () => {
    expect(isNotableTransition(null, "REDEMPTION")).toBe(false);
  });

  it("stays quiet when nothing changed", () => {
    expect(isNotableTransition("REDEMPTION", "REDEMPTION")).toBe(false);
  });

  it("never fires on a transition involving UNKNOWN", () => {
    // A registry blip at 3am must not read as "you lost the domain".
    expect(isNotableTransition("REDEMPTION", "UNKNOWN")).toBe(false);
    expect(isNotableTransition("UNKNOWN", "AVAILABLE")).toBe(false);
  });

  it("fires on the transitions worth waking up for", () => {
    expect(isNotableTransition("REDEMPTION", "PENDING_DELETE")).toBe(true);
    expect(isNotableTransition("PENDING_DELETE", "AVAILABLE")).toBe(true);
    expect(isNotableTransition("REDEMPTION", "REGISTERED")).toBe(true);
    expect(isNotableTransition("AVAILABLE", "REGISTERED")).toBe(true);
  });
});

describe("describeTransition", () => {
  it("distinguishes a renewal from someone else buying it", () => {
    expect(describeTransition("booknow.me", "REDEMPTION", "REGISTERED")).toContain("renewed");
    expect(describeTransition("booknow.me", "AVAILABLE", "REGISTERED")).toContain("missed it");
  });

  it("says plainly when it is buyable", () => {
    expect(describeTransition("booknow.me", "PENDING_DELETE", "AVAILABLE")).toContain("AVAILABLE");
  });
});
