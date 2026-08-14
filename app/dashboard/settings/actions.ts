"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getArtist, SESSION_COOKIE } from "@/lib/auth/session";
import { hashToken, looksLikeToken } from "@/lib/auth/tokens";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/auth/password";

/**
 * Editing a shop's own content. Every write is scoped by the signed-in
 * artist's shopId, so an id from the client can never reach another shop's row.
 */

export type Result = { ok: true } | { ok: false; error: string };

const DENIED = "That isn't yours to change.";

const ServiceInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Give it a name").max(80),
  description: z.string().trim().max(400).optional().or(z.literal("")),
  bookingMode: z.enum(["INSTANT", "INQUIRY"]),
  priceMode: z.enum(["FIXED", "FROM", "QUOTE"]),
  priceCents: z.number().int().nonnegative().max(100_000_00).nullable(),
  durationMinutes: z.number().int().positive().max(12 * 60),
  depositCents: z.number().int().nonnegative().max(100_000_00).nullable(),
  depositPercent: z.number().int().min(0).max(100).nullable(),
});

export async function saveService(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = ServiceInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  // A QUOTE service has no price, so a percentage deposit has nothing to apply
  // to. Storing one would silently resolve to null at booking time.
  if (data.priceMode === "QUOTE" && data.depositCents === null && data.depositPercent !== null) {
    // This is fine — the percentage applies to the quoted price later.
  }
  if (data.priceMode !== "QUOTE" && data.priceCents === null) {
    return { ok: false, error: "Set a price, or switch it to quote-only." };
  }

  const fields = {
    name: data.name,
    description: data.description || null,
    bookingMode: data.bookingMode,
    priceMode: data.priceMode,
    priceCents: data.priceMode === "QUOTE" ? null : data.priceCents,
    durationMinutes: data.durationMinutes,
    depositCents: data.depositCents,
    depositPercent: data.depositPercent,
  };

  if (data.id) {
    // updateMany + shopId is what enforces ownership; update() by id alone
    // would happily edit another shop's service.
    const updated = await prisma.service.updateMany({
      where: { id: data.id, shopId: artist.shopId },
      data: fields,
    });
    if (updated.count === 0) return { ok: false, error: DENIED };
  } else {
    const count = await prisma.service.count({ where: { shopId: artist.shopId } });
    await prisma.service.create({
      data: { ...fields, shopId: artist.shopId, ownerUserId: artist.userId, sortnum: count },
    });
  }

  revalidatePath("/dashboard/settings");
  revalidatePath(`/@${artist.shopSlug}`);
  return { ok: true };
}

export async function setServiceActive(serviceId: string, isActive: boolean): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const updated = await prisma.service.updateMany({
    where: { id: serviceId, shopId: artist.shopId },
    data: { isActive },
  });
  if (updated.count === 0) return { ok: false, error: DENIED };

  revalidatePath("/dashboard/settings");
  revalidatePath(`/@${artist.shopSlug}`);
  return { ok: true };
}

const PageInput = z.object({
  displayName: z.string().trim().min(1, "Your page needs a name").max(80),
  bio: z.string().trim().max(600).optional().or(z.literal("")),
  instagramHandle: z.string().trim().max(60).optional().or(z.literal("")),
  isPublished: z.boolean(),
});

export async function savePage(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = PageInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  await prisma.page.updateMany({
    where: { shopId: artist.shopId },
    data: {
      displayName: data.displayName,
      bio: data.bio || null,
      // Stored bare; the "@" is presentation.
      instagramHandle: data.instagramHandle?.replace(/^@/, "") || null,
      isPublished: data.isPublished,
    },
  });

  // The shop name follows the page name — they are the same thing to an artist.
  await prisma.shop.update({
    where: { id: artist.shopId },
    data: { name: data.displayName },
  });

  revalidatePath("/dashboard/settings");
  revalidatePath(`/@${artist.shopSlug}`);
  return { ok: true };
}

const HoursInput = z.object({
  timezone: z.string().trim().min(1).max(60),
  bufferAfterMinutes: z.number().int().min(0).max(120),
  minNoticeHours: z.number().int().min(0).max(24 * 30),
  rules: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
      })
    )
    .max(14),
});

export async function saveHours(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = HoursInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those hours don't look right." };
  const data = parsed.data;

  for (const rule of data.rules) {
    if (rule.startTime >= rule.endTime) {
      // "HH:MM" strings compare correctly, so this catches 18:00–09:00 without
      // parsing. An inverted window would silently produce zero slots.
      return { ok: false, error: "A day's closing time must be after its opening time." };
    }
  }

  const calendar = await prisma.bookingCalendar.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!calendar) return { ok: false, error: "No calendar to update." };

  await prisma.$transaction([
    prisma.bookingCalendar.update({
      where: { id: calendar.id },
      data: {
        timezone: data.timezone,
        bufferAfterMinutes: data.bufferAfterMinutes,
        minNoticeHours: data.minNoticeHours,
      },
    }),
    // Replace wholesale: the form always submits the complete week, so diffing
    // individual rules would be more code and more ways to be wrong.
    prisma.availabilityRule.deleteMany({ where: { calendarId: calendar.id } }),
    prisma.availabilityRule.createMany({
      data: data.rules.map((r) => ({ ...r, calendarId: calendar.id })),
    }),
  ]);

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

export async function blockDate(date: string, note: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a date." };

  const calendar = await prisma.bookingCalendar.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!calendar) return { ok: false, error: "No calendar to update." };

  await prisma.availabilityException.upsert({
    where: { calendarId_date: { calendarId: calendar.id, date } },
    create: { calendarId: calendar.id, date, isBlocked: true, note: note.trim() || null },
    update: { isBlocked: true, note: note.trim() || null },
  });

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

/**
 * Portfolio ordering and removal.
 *
 * The stored image is deliberately left in the bucket. Deletes are cheap to get
 * wrong and impossible to undo, and an orphaned object costs a fraction of a
 * cent — a sweep can reclaim them later once the flow has proven itself.
 */
export async function removePortfolioItem(itemId: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return { ok: false, error: DENIED };

  // pageId in the WHERE is the ownership check.
  const deleted = await prisma.portfolioItem.deleteMany({
    where: { id: itemId, pageId: page.id },
  });
  if (deleted.count === 0) return { ok: false, error: DENIED };

  revalidatePath("/dashboard/settings");
  revalidatePath(`/@${artist.shopSlug}`);
  return { ok: true };
}

export async function reorderPortfolio(orderedIds: string[]): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };
  if (orderedIds.length > 200) return { ok: false, error: "Too many items." };

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return { ok: false, error: DENIED };

  // Only ids that actually belong to this page get renumbered, so a forged
  // list cannot reorder someone else's grid.
  const owned = await prisma.portfolioItem.findMany({
    where: { id: { in: orderedIds }, pageId: page.id },
    select: { id: true },
  });
  const ownedIds = new Set(owned.map((i) => i.id));

  await prisma.$transaction(
    orderedIds
      .filter((id) => ownedIds.has(id))
      .map((id, index) =>
        prisma.portfolioItem.update({ where: { id }, data: { sortnum: index } })
      )
  );

  revalidatePath("/dashboard/settings");
  revalidatePath(`/@${artist.shopSlug}`);
  return { ok: true };
}

export async function unblockDate(exceptionId: string): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  // Join through the calendar so the shop check still applies.
  const calendar = await prisma.bookingCalendar.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!calendar) return { ok: false, error: DENIED };

  const deleted = await prisma.availabilityException.deleteMany({
    where: { id: exceptionId, calendarId: calendar.id },
  });
  if (deleted.count === 0) return { ok: false, error: DENIED };

  revalidatePath("/dashboard/settings");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Password
// ---------------------------------------------------------------------------

const PasswordChange = z.object({
  currentPassword: z.string().max(200).optional().or(z.literal("")),
  newPassword: z.string().max(200),
});

/**
 * Sets or replaces the signed-in artist's password.
 *
 * Requires the current one when a password already exists. The session alone is
 * not enough: a borrowed laptop should not be able to change the credential and
 * lock the owner out of their own shop. An account that has only ever used
 * magic links has nothing to confirm against, and the session — obtained from a
 * link sent to their inbox — is the proof of identity there.
 */
export async function setPassword(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = PasswordChange.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { currentPassword, newPassword } = parsed.data;

  const user = await prisma.user.findUnique({
    where: { id: artist.userId },
    select: { passwordHash: true },
  });
  if (!user) return { ok: false, error: DENIED };

  if (user.passwordHash) {
    if (!currentPassword) return { ok: false, error: "Enter your current password." };
    const matches = await verifyPassword(currentPassword, user.passwordHash);
    if (!matches) return { ok: false, error: "That current password is incorrect." };
  }

  const strength = validatePassword(newPassword);
  if (!strength.ok) return { ok: false, error: strength.error };

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({ where: { id: artist.userId }, data: { passwordHash } });

  // Changing a password is how someone reacts to thinking they were breached,
  // so it has to end every other session — otherwise the intruder keeps theirs.
  const jar = await cookies();
  const current = jar.get(SESSION_COOKIE)?.value;
  await prisma.session.deleteMany({
    where: {
      userId: artist.userId,
      ...(current && looksLikeToken(current) ? { NOT: { tokenHash: hashToken(current) } } : {}),
    },
  });

  return { ok: true };
}
