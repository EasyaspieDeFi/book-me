import { z } from "zod";

/**
 * The WHOIS registrant.
 *
 * ICANN requires a real, reachable contact on every registration, and the
 * registry will suspend a domain whose contact bounces. The validation here is
 * therefore stricter than the rest of the app's forms — a typo in this postal
 * code is not a cosmetic problem, it is a domain that stops resolving 15 days
 * later.
 */

export const RegistrantInput = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  // Solo artists have no company. The action fills this from the shop name
  // rather than making someone invent one.
  organizationName: z.string().trim().max(100).optional().or(z.literal("")),
  email: z.email("That email doesn't look right").max(120),
  phone: z
    .string()
    .trim()
    // The registrar wants +CC.NUMBER and rejects anything else, so this is
    // checked here rather than discovered as a registrar error after payment.
    .regex(/^\+[1-9]\d{6,17}$/, "Use the international form, like +15551234567"),
  address1: z.string().trim().min(1, "Street address is required").max(120),
  address2: z.string().trim().max(120).optional().or(z.literal("")),
  city: z.string().trim().min(1, "City is required").max(80),
  stateOrProvince: z.string().trim().min(1, "State or province is required").max(80),
  postalCode: z.string().trim().min(1, "Postal code is required").max(20),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use the two-letter country code, like US"),
});

export type RegistrantFields = z.infer<typeof RegistrantInput>;

/**
 * Is this profile complete enough to register with?
 *
 * Checked again at checkout rather than trusted from a flag: the row can be
 * older than the current required-field set, and finding out at the registrar —
 * after the card is charged — is the expensive way to learn it.
 */
export function registrantIsComplete(
  profile: {
    firstName: string;
    lastName: string;
    organizationName: string;
    email: string;
    phone: string;
    address1: string;
    city: string;
    stateOrProvince: string;
    postalCode: string;
    countryCode: string;
  } | null
): boolean {
  if (!profile) return false;

  return [
    profile.firstName,
    profile.lastName,
    profile.organizationName,
    profile.email,
    profile.phone,
    profile.address1,
    profile.city,
    profile.stateOrProvince,
    profile.postalCode,
    profile.countryCode,
  ].every((value) => typeof value === "string" && value.trim().length > 0);
}
