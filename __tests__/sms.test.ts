import { afterEach, describe, expect, it } from "vitest";
import { smsIsConfigured, toE164 } from "@/lib/sms/send";
import {
  bookingConfirmedSms,
  depositConfirmedSms,
  reminderSms,
  smsIsEnabledFor,
} from "@/lib/sms/booking";

const data = {
  clientPhone: "+15551234567",
  clientName: "Sam",
  shopName: "Salon Mar",
  serviceName: "Cut & style",
  startsAt: new Date("2026-09-01T17:00:00.000Z"),
  timezone: "America/Los_Angeles",
  manageToken: "abc123",
};

describe("toE164", () => {
  it("passes through a well-formed international number", () => {
    expect(toE164("+15551234567")).toBe("+15551234567");
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("assumes +1 for a bare 10-digit US number", () => {
    expect(toE164("(555) 123-4567")).toBe("+15551234567");
    expect(toE164("555.123.4567")).toBe("+15551234567");
    expect(toE164("15551234567")).toBe("+15551234567");
  });

  it("refuses anything it cannot confidently normalise", () => {
    // Every one of these would be a billed message to the wrong person, or a
    // billed rejection. Refusing is cheaper than guessing.
    expect(toE164("12345")).toBeNull();
    expect(toE164("call me")).toBeNull();
    expect(toE164("")).toBeNull();
    expect(toE164(null)).toBeNull();
    expect(toE164("07700 900123")).toBeNull(); // UK national form, no country code
  });

  it("rejects an international number that is too long or too short", () => {
    expect(toE164("+1")).toBeNull();
    expect(toE164(`+${"9".repeat(20)}`)).toBeNull();
  });
});

describe("smsIsConfigured", () => {
  const ORIGINAL = { ...process.env };
  afterEach(() => {
    process.env = { ...ORIGINAL };
  });

  function setEnv(values: Record<string, string | undefined>) {
    for (const key of [
      "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN",
      "TWILIO_API_KEY_SID",
      "TWILIO_API_KEY_SECRET",
      "TWILIO_FROM_NUMBER",
    ]) {
      delete process.env[key];
    }
    Object.assign(process.env, values);
  }

  it("accepts an API Key with no account Auth Token present", () => {
    // The point of the subaccount split: an API Key is scoped and revocable,
    // unlike the account token which can close the account outright.
    setEnv({
      TWILIO_ACCOUNT_SID: "ACsub",
      TWILIO_API_KEY_SID: "SKkey",
      TWILIO_API_KEY_SECRET: "secret",
      TWILIO_FROM_NUMBER: "+15550001111",
    });
    expect(smsIsConfigured()).toBe(true);
  });

  it("still accepts an Auth Token, for a simpler setup", () => {
    setEnv({
      TWILIO_ACCOUNT_SID: "ACsub",
      TWILIO_AUTH_TOKEN: "token",
      TWILIO_FROM_NUMBER: "+15550001111",
    });
    expect(smsIsConfigured()).toBe(true);
  });

  it("is not configured on a half-supplied API Key", () => {
    setEnv({
      TWILIO_ACCOUNT_SID: "ACsub",
      TWILIO_API_KEY_SID: "SKkey",
      TWILIO_FROM_NUMBER: "+15550001111",
    });
    expect(smsIsConfigured()).toBe(false);
  });

  it("is not configured without a sending account or a from number", () => {
    setEnv({ TWILIO_API_KEY_SID: "SKkey", TWILIO_API_KEY_SECRET: "s", TWILIO_FROM_NUMBER: "+1555" });
    expect(smsIsConfigured()).toBe(false);

    setEnv({ TWILIO_ACCOUNT_SID: "ACsub", TWILIO_API_KEY_SID: "SKkey", TWILIO_API_KEY_SECRET: "s" });
    expect(smsIsConfigured()).toBe(false);
  });
});

describe("smsIsEnabledFor", () => {
  it("is the single premium gate", () => {
    expect(smsIsEnabledFor({ smsEnabled: true })).toBe(true);
    expect(smsIsEnabledFor({ smsEnabled: false })).toBe(false);
  });
});

describe("message templates", () => {
  it("puts the opt-out on the first message a client receives", () => {
    // US carriers require it on the opening message of a conversation; without
    // it the campaign gets flagged.
    expect(bookingConfirmedSms(data)).toContain("STOP");
  });

  it("names the shop, so the text is not from an unknown number", () => {
    for (const body of [bookingConfirmedSms(data), reminderSms(data), depositConfirmedSms(data)]) {
      expect(body).toContain("Salon Mar");
    }
  });

  it("always carries the manage link", () => {
    for (const body of [bookingConfirmedSms(data), reminderSms(data), depositConfirmedSms(data)]) {
      expect(body).toContain("/book/manage/abc123");
    }
  });

  it("renders the time with a zone rather than a bare wall clock", () => {
    // A client in a different timezone must not be told "5:00" with no anchor.
    expect(reminderSms(data)).toMatch(/P[DS]T/);
  });

  it("handles a booking with no time yet", () => {
    const inquiry = { ...data, startsAt: null };
    expect(bookingConfirmedSms(inquiry)).toContain("we got your request");
    expect(() => reminderSms(inquiry)).not.toThrow();
  });

  it("keeps the reminder inside two SMS segments", () => {
    // Over 160 GSM-7 characters Twilio bills per extra segment. The reminder is
    // the one sent to every client of every booking, so its length is the
    // running cost of the feature.
    expect(reminderSms(data).length).toBeLessThanOrEqual(320);
  });
});
