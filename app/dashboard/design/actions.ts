"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { CONTENT_VERSION, HeaderSchema, parseContent } from "@/lib/page/content";
import { ThemeSchema } from "@/lib/page/theme";
import type { Prisma } from "@prisma/client";

/**
 * Saving a page's design.
 *
 * Everything is re-validated here even though the editor validated it on the
 * way out. A server action is a public endpoint: the browser is where the
 * schema is a convenience, and this is where it is a control. That matters more
 * than usual for this table — `contentJson` is rendered into every visitor's
 * page, so an unchecked string here is stored XSS with a distribution channel.
 */

export type Result = { ok: true } | { ok: false; error: string };

const DENIED = "That isn't yours to change.";

const SectionArray = z.array(z.record(z.string(), z.unknown())).max(40);

const DesignInput = z.object({
  content: z.object({
    version: z.number().int().optional(),
    theme: ThemeSchema,
    header: HeaderSchema,
    sections: SectionArray,
  }),
  displayName: z.string().trim().min(1, "Your page needs a name").max(80),
  bio: z.string().trim().max(600),
});

export async function saveDesign(input: unknown): Promise<Result> {
  const artist = await getArtist();
  if (!artist) return { ok: false, error: DENIED };

  const parsed = DesignInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  // Sections go back through parseContent rather than being validated inline:
  // it applies the same per-block discriminated union the reader uses, so a
  // block this server doesn't recognise is dropped instead of failing the save
  // — which is what keeps a rolling deploy from bricking someone's editor.
  const content = parseContent({
    version: CONTENT_VERSION,
    theme: parsed.data.content.theme,
    header: parsed.data.content.header,
    sections: parsed.data.content.sections,
  });

  const page = await prisma.page.findFirst({
    where: { shopId: artist.shopId },
    select: { id: true },
  });
  if (!page) return { ok: false, error: DENIED };

  await prisma.page.update({
    where: { id: page.id },
    data: {
      contentJson: content as unknown as Prisma.InputJsonObject,
      displayName: parsed.data.displayName,
      bio: parsed.data.bio || null,
    },
  });

  // The shop name follows the page name — they are the same thing to an artist.
  await prisma.shop.update({
    where: { id: artist.shopId },
    data: { name: parsed.data.displayName },
  });

  revalidatePath(`/@${artist.shopSlug}`);
  revalidatePath("/dashboard/design");
  revalidatePath("/dashboard/settings");
  return { ok: true };
}
