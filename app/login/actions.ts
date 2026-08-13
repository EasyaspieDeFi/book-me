"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { sendEmail } from "@/lib/email/send";
import { generateToken, hashToken, loginTokenExpiry, LOGIN_TOKEN_TTL_MINUTES } from "@/lib/auth/tokens";
import { pruneExpiredAuth } from "@/lib/auth/session";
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
