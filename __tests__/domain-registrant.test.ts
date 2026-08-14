import { describe, expect, it } from "vitest";
import { RegistrantInput, registrantIsComplete } from "@/lib/domains/registrant";

const valid = {
  firstName: "Mar",
  lastName: "Delgado",
  organizationName: "Salon Mar",
  email: "mar@example.com",
  phone: "+15551234567",
  address1: "14 Alder St",
  address2: "",
  city: "Portland",
  stateOrProvince: "OR",
  postalCode: "97205",
  countryCode: "US",
};

describe("RegistrantInput", () => {
  it("accepts a complete contact", () => {
    expect(RegistrantInput.safeParse(valid).success).toBe(true);
  });

  it("requires the international phone form the registrar demands", () => {
    // The registrar rejects these outright, so catching them here is the
    // difference between a form error and a failed registration after payment.
    expect(RegistrantInput.safeParse({ ...valid, phone: "555-123-4567" }).success).toBe(false);
    expect(RegistrantInput.safeParse({ ...valid, phone: "15551234567" }).success).toBe(false);
    expect(RegistrantInput.safeParse({ ...valid, phone: "+15551234567" }).success).toBe(true);
  });

  it("requires a two-letter country code and uppercases it", () => {
    const parsed = RegistrantInput.safeParse({ ...valid, countryCode: "us" });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.countryCode).toBe("US");

    expect(RegistrantInput.safeParse({ ...valid, countryCode: "USA" }).success).toBe(false);
  });

  it("rejects a malformed email", () => {
    expect(RegistrantInput.safeParse({ ...valid, email: "mar@" }).success).toBe(false);
  });

  it("treats the organisation as optional — solo artists have no company", () => {
    expect(RegistrantInput.safeParse({ ...valid, organizationName: "" }).success).toBe(true);
  });

  it("requires the address fields the registry checks", () => {
    for (const field of ["firstName", "lastName", "address1", "city", "stateOrProvince", "postalCode"]) {
      expect(RegistrantInput.safeParse({ ...valid, [field]: "  " }).success).toBe(false);
    }
  });
});

describe("registrantIsComplete", () => {
  const stored = { ...valid, address2: null };

  it("is false without a profile at all", () => {
    expect(registrantIsComplete(null)).toBe(false);
  });

  it("is true for a stored profile with every required field", () => {
    expect(registrantIsComplete(stored)).toBe(true);
  });

  it("is false when a required field was left blank by an older write", () => {
    // The point of re-checking rather than trusting a flag: rows can predate
    // the current required-field set, and the expensive place to find out is
    // the registrar, after the card is charged.
    expect(registrantIsComplete({ ...stored, postalCode: "" })).toBe(false);
    expect(registrantIsComplete({ ...stored, organizationName: "   " })).toBe(false);
  });

  it("ignores address2, which is genuinely optional", () => {
    expect(registrantIsComplete({ ...stored, address2: null })).toBe(true);
  });
});
