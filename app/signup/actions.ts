"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { validateHandle } from "@/lib/handle";
import { templateFor } from "@/lib/onboarding/templates";
import { sendEmail } from "@/lib/email/send";
import { generateToken, hashToken, loginTokenExpiry } from "@/lib/auth/tokens";
import { hashPassword, validatePassword } from "@/lib/auth/password";
import { clientIp, limitKey, rateLimit } from "@/lib/security/rateLimit";

export type SignupResult = { ok: true } | { ok: false; error: string; field?: string };

const Input = z.object({
  email: z.string().trim().toLowerCase().email("That email doesn't look right").max(160),
  password: z.string().max(200).default(""),
  displayName: z.string().trim().min(1, "What should your page be called?").max(80),
  handle: z.string().trim().min(1, "Pick a handle"),
  trade: z.enum(["TATTOO", "HAIR", "NAILS"]),
  timezone: z.string().trim().max(60).optional(),
});

function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

/** Is this handle free? Used by the signup form as you type. */
export async function checkHandle(raw: string): Promise<{ available: boolean; error?: string }> {
  const validated = validateHandle(raw);
  if (!validated.ok) return { available: false, error: validated.error };

  const taken = await prisma.page.findUnique({
    where: { slug: validated.slug },
    select: { id: true },
  });
  return taken ? { available: false, error: "That handle is taken." } : { available: true };
}

export async function createShop(input: unknown): Promise<SignupResult> {
  const ip = clientIp(await headers());
  const limited = rateLimit({ key: limitKey("signup", ip), limit: 5, windowSeconds: 3600 });
  if (!limited.ok) return { ok: false, error: "Too many signups from here. Try again later." };

  const parsed = Input.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first.message, field: String(first.path[0] ?? "") };
  }
  const data = parsed.data;

  const handle = validateHandle(data.handle);
  if (!handle.ok) return { ok: false, error: handle.error, field: "handle" };

  // Optional on purpose. The pitch on the landing page is that this takes a
  // minute and asks for nothing, and a required password is one more box
  // between an artist and a live page. Anyone who skips it signs in by link,
  // exactly as before, and can set one later in Settings.
  const wantsPassword = data.password.length > 0;
  if (wantsPassword) {
    const strength = validatePassword(data.password);
    if (!strength.ok) return { ok: false, error: strength.error, field: "password" };
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true, passwordHash: true, memberships: { select: { id: true }, take: 1 } },
  });
  if (existingUser && existingUser.memberships.length > 0) {
    return { ok: false, error: "That email already has a shop. Sign in instead.", field: "email" };
  }

  const template = templateFor(data.trade);
  const timezone = data.timezone || "America/Los_Angeles";
  const passwordHash = wantsPassword ? await hashPassword(data.password) : null;

  try {
    // One transaction: a half-built shop (page but no calendar) would render a
    // booking page that cannot take a booking.
    await prisma.$transaction(async (tx) => {
      // An existing row here has no shop — the check above rejected those — so
      // it is a half-finished signup rather than somebody else's account. Its
      // password is still left alone if it has one: this form is unauthenticated,
      // and overwriting a stored credential from it would be a takeover.
      const user =
        existingUser ??
        (await tx.user.create({
          data: { email: data.email, passwordHash },
          select: { id: true, memberships: true },
        }));

      if (passwordHash && existingUser && !existingUser.passwordHash) {
        await tx.user.update({ where: { id: existingUser.id }, data: { passwordHash } });
      }

      const shop = await tx.shop.create({
        data: {
          name: data.displayName,
          slug: handle.slug,
          trade: data.trade,
          members: { create: { userId: user.id, role: "OWNER" } },
        },
      });

      await tx.page.create({
        data: {
          shopId: shop.id,
          ownerUserId: user.id,
          slug: handle.slug,
          displayName: data.displayName,
          // Unpublished until they've had a look at it.
          isPublished: false,
        },
      });

      await tx.service.createMany({
        data: template.services.map((s, i) => ({
          shopId: shop.id,
          ownerUserId: user.id,
          name: s.name,
          description: s.description,
          bookingMode: s.bookingMode,
          priceMode: s.priceMode,
          priceCents: s.priceCents,
          durationMinutes: s.durationMinutes,
          depositCents: s.depositCents,
          depositPercent: s.depositPercent,
          sortnum: i,
        })),
      });

      await tx.bookingCalendar.create({
        data: {
          shopId: shop.id,
          ownerUserId: user.id,
          slug: "main",
          timezone,
          bufferAfterMinutes: template.bufferAfterMinutes,
          minNoticeHours: template.minNoticeHours,
          availabilityRules: { create: template.hours },
        },
      });
    });
  } catch (err) {
    // Two people can claim the same handle at once; the unique index is what
    // actually decides, so report that rather than a generic failure.
    const message = err instanceof Error ? err.message : "";
    if (message.includes("Unique constraint")) {
      return { ok: false, error: "That handle was just taken. Try another.", field: "handle" };
    }
    throw err;
  }

  // Straight into the same magic-link flow as signing in — no password to set.
  const token = generateToken();
  await prisma.loginToken.create({
    data: { tokenHash: hashToken(token), email: data.email, expiresAt: loginTokenExpiry() },
  });

  await sendEmail({
    to: data.email,
    subject: `Your ${BRAND.name} page is ready`,
    preheader: "Tap the link inside to finish setting it up.",
    text: [
      `${data.displayName} is set up at ${appUrl()}/@${handle.slug}`,
      "",
      "Tap to finish setting it up:",
      "",
      `${appUrl()}/login/verify?token=${token}`,
      "",
      "This link works once and expires in 15 minutes.",
    ].join("\n"),
  });

  return { ok: true };
}
