"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { sendEmail } from "@/lib/email/send";
import { generateToken, hashToken, loginTokenExpiry, LOGIN_TOKEN_TTL_MINUTES } from "@/lib/auth/tokens";
import { createSession, pruneExpiredAuth } from "@/lib/auth/session";
import { verifyPassword } from "@/lib/auth/password";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

export type LoginResult = { ok: true } | { ok: false; error: string };

const Input = z.object({
  email: z.string().trim().toLowerCase().email("That email doesn't look right").max(160),
});

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export async function requestMagicLink(input: unknown): Promise<LoginResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { email } = parsed.data;

  const ip = clientIp(await headers());
  // Two budgets: one stops a single host spraying addresses, the other stops
  // one address being mailbombed from many hosts.
  const byIp = rateLimit({ key: limitKey("login-ip", ip), limit: 10, windowSeconds: 900 });
  const byEmail = rateLimit({ key: limitKey("login-email", email), limit: 5, windowSeconds: 900 });
  if (!byIp.ok || !byEmail.ok) {
    return { ok: false, error: "Too many attempts. Try again in a few minutes." };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, memberships: { select: { id: true }, take: 1 } },
  });

  // Only actually send to a real user with a shop — but ALWAYS return the same
  // result. Reporting "no such account" would turn this form into a way to
  // test which artists have signed up.
  if (user && user.memberships.length > 0) {
    const token = generateToken();
    await prisma.loginToken.create({
      data: { tokenHash: hashToken(token), email, expiresAt: loginTokenExpiry() },
    });

    const link = `${appUrl()}/login/verify?token=${token}`;
    await sendEmail({
      to: email,
      subject: `Your ${BRAND.name} sign-in link`,
      // Without this the preview line in the inbox is the URL, which reads as
      // phishing on exactly the email people are most wary of.
      preheader: `Works once, expires in ${LOGIN_TOKEN_TTL_MINUTES} minutes.`,
      text: [
        "Tap to sign in:",
        "",
        link,
        "",
        `This link works once and expires in ${LOGIN_TOKEN_TTL_MINUTES} minutes.`,
        "If you didn't ask for it, ignore this email.",
      ].join("\n"),
    });
  }

  // Piggyback the cleanup on a low-traffic action rather than adding a cron.
  await pruneExpiredAuth().catch(() => {});

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Password sign-in
// ---------------------------------------------------------------------------

const PasswordInput = z.object({
  email: z.string().trim().toLowerCase().email("That email doesn't look right").max(160),
  password: z.string().min(1, "Enter your password").max(200),
});

/**
 * A real hash of a random string, compared against when the email is unknown or
 * the account has no password set.
 *
 * Returning early in those cases would answer in a millisecond while a real
 * account takes the full scrypt cost, and that difference is measurable over a
 * handful of requests — it turns this form into a way to enumerate which
 * artists have signed up. Doing the same work regardless is the only way the
 * two paths take the same time.
 */
const DUMMY_HASH =
  "scrypt$32768$8$1$3J8MHCVfsB5/iSYF+Pv5JQ==$NwfqQNk2yXzv9WPVo1Mm5f3CIAr0vEq+T8KWoFhydQqQNKaWVTiaYXnmwYDPNONm3gVNw7M69j4fjIwwv4W36w==";

export async function signInWithPassword(input: unknown): Promise<LoginResult> {
  const parsed = PasswordInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;

  // Tighter than the magic-link budget: that one costs an attacker an email to
  // somebody else's inbox, this one is a direct guess at a credential.
  const ip = clientIp(await headers());
  const byIp = rateLimit({ key: limitKey("password-ip", ip), limit: 20, windowSeconds: 900 });
  const byEmail = rateLimit({ key: limitKey("password-email", email), limit: 8, windowSeconds: 900 });
  if (!byIp.ok || !byEmail.ok) {
    return { ok: false, error: "Too many attempts. Try again in a few minutes." };
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, memberships: { select: { id: true }, take: 1 } },
  });

  const usable = user && user.memberships.length > 0 && user.passwordHash;
  const matches = await verifyPassword(password, usable ? user.passwordHash : DUMMY_HASH);

  // One message for every failure. "No account with that email" and "wrong
  // password" are separately useful to somebody working through a list.
  if (!usable || !matches) {
    return { ok: false, error: "Email or password is incorrect." };
  }

  await createSession(user.id);
  return { ok: true };
}
