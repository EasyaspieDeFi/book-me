import { z } from "zod";
import { BANDS, DEFAULT_THEME, ThemeSchema, parseTheme, type BandId, type Theme } from "./theme";

/**
 * What a bio page is made of.
 *
 * `Page.contentJson` holds `{ version, theme, header, sections }` — the same
 * shape Staging-Totsuka's LandingPage uses, with the sections swapped for ones
 * that mean something to an artist. Two rules make this survivable:
 *
 *  1. **Nothing here is required.** A page saved before this existed parses to
 *     the default layout (portfolio, then services), which is exactly what it
 *     rendered before. No backfill, no migration.
 *  2. **A bad block is dropped, not fatal.** Sections are parsed individually,
 *     so one malformed entry from an old version costs that block, not the page.
 */

export const CONTENT_VERSION = 1;

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

/** Declared here rather than beside the header schema below because the image
 *  block needs it too, and a `const` used above its declaration would throw
 *  while this module is still evaluating. */
const SAFE_URL = /^(?:\/[A-Za-z0-9._~\-/]*|https:\/\/[A-Za-z0-9._~\-/:%]+)$/;

const base = {
  id: z.string().min(1).max(40),
  enabled: z.boolean().default(true),
  /** The block's background band. Defaults to none, so every stored page keeps
   *  the flat ground it was designed against. */
  band: z.enum(Object.keys(BANDS) as [BandId, ...BandId[]]).default("none"),
};

const title = z.string().trim().max(60).nullable().default(null);

/** Links are the MySpace part. Anything an artist wants to point at: a shop
 *  address, an aftercare PDF, their TikTok, a Spotify playlist. */
const LinkItem = z.object({
  label: z.string().trim().min(1).max(60),
  url: z.string().trim().min(1).max(500),
  emoji: z.string().trim().max(8).nullable().default(null),
});

const SectionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("portfolio"), title }),
  z.object({ ...base, type: z.literal("services"), title }),
  z.object({
    ...base,
    type: z.literal("text"),
    title,
    body: z.string().trim().max(2000).default(""),
  }),
  z.object({
    ...base,
    type: z.literal("links"),
    title,
    items: z.array(LinkItem).max(20).default([]),
  }),
  z.object({
    ...base,
    type: z.literal("faq"),
    title,
    items: z
      .array(
        z.object({
          q: z.string().trim().min(1).max(160),
          a: z.string().trim().max(1000).default(""),
        })
      )
      .max(20)
      .default([]),
  }),
  z.object({
    ...base,
    type: z.literal("quote"),
    text: z.string().trim().max(400).default(""),
    attribution: z.string().trim().max(80).nullable().default(null),
  }),
  z.object({
    ...base,
    type: z.literal("announcement"),
    text: z.string().trim().max(280).default(""),
    emoji: z.string().trim().max(8).nullable().default(null),
  }),
  z.object({
    ...base,
    type: z.literal("divider"),
    style: z.enum(["line", "dots", "sparkle"]).default("line"),
  }),

  /**
   * A written price list, which is *not* the services block.
   *
   * The services block is the live bookable menu — every row is something a
   * client can tap and pay a deposit on. A salon's full price list is a
   * different document: forty rows across four categories, add-ons that only
   * make sense next to the thing they attach to ("Extra length +$25"), and a
   * closing note about consultation. Trying to serve both from one list makes
   * the bookable menu unbookable, so this is a separate, purely presentational
   * block that an artist can put their whole card on.
   *
   * The rows are one flat list rather than nested groups. It renders as groups
   * — a `heading` row opens a new one — but a flat list means the editor is the
   * same add/reorder/remove repeater as links and FAQ, and reordering across a
   * category boundary is just two taps rather than a drag between containers.
   */
  z.object({
    ...base,
    type: z.literal("pricelist"),
    title,
    rows: z
      .array(
        z.object({
          kind: z.enum(["heading", "item"]).default("item"),
          label: z.string().trim().max(80).default(""),
          /** Free text, not a number: "$85", "from $150", "+$25", "Inquire". */
          price: z.string().trim().max(24).default(""),
        })
      )
      .max(80)
      .default([]),
    footnote: z.string().trim().max(400).default(""),
  }),

  /** A single photo as its own block — the thing that breaks a long page into
   *  chapters. Full-bleed by default because that is the whole point of it. */
  z.object({
    ...base,
    type: z.literal("image"),
    url: z.string().regex(SAFE_URL).max(500).nullable().default(null),
    caption: z.string().trim().max(160).nullable().default(null),
    aspect: z.enum(["wide", "square", "portrait", "tall"]).default("wide"),
    /** False insets the photo into the page's margin and rounds it. */
    fullBleed: z.boolean().default(true),
  }),
]);

export type Section = z.infer<typeof SectionSchema>;
export type SectionType = Section["type"];

/** Blocks that render live data and therefore exist at most once. */
export const SINGLETON_TYPES: SectionType[] = ["portfolio", "services"];

export const SECTION_META: Record<
  SectionType,
  { label: string; hint: string; emoji: string }
> = {
  portfolio: { label: "Photos", hint: "Your work, in a grid", emoji: "🖼" },
  services: { label: "Services", hint: "The bookable menu", emoji: "💸" },
  pricelist: { label: "Price list", hint: "Your full card, by category", emoji: "🧾" },
  image: { label: "Big photo", hint: "One photo, edge to edge", emoji: "📷" },
  text: { label: "Text", hint: "About you, policies, anything", emoji: "✍️" },
  links: { label: "Links", hint: "Instagram, TikTok, your shop", emoji: "🔗" },
  faq: { label: "FAQ", hint: "Questions you answer every week", emoji: "❓" },
  quote: { label: "Client quote", hint: "Something nice someone said", emoji: "💬" },
  announcement: { label: "Announcement", hint: "Books open, guest spots", emoji: "📣" },
  divider: { label: "Divider", hint: "A little breathing room", emoji: "➖" },
};

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

export const HEADER_LAYOUTS = {
  cover: "Big photo",
  classic: "Classic",
  centered: "Centred",
  card: "Card",
} as const;

export type HeaderLayout = keyof typeof HEADER_LAYOUTS;

export const HeaderSchema = z.object({
  // `cover` — a full-bleed photo with the artist's name over the foot of it —
  // is the default because it is what the page rendered before it was
  // customisable, and a stored page with no header block must keep looking
  // exactly as its owner last saw it.
  layout: z.enum(["cover", "classic", "centered", "card"]).default("cover"),
  /** Falls back to the first portfolio photo when unset. */
  coverUrl: z.string().regex(SAFE_URL).max(500).nullable().default(null),
  /**
   * A wordmark, shown in place of the typeset name.
   *
   * Artists in these trades usually arrive with a logo already — it is on their
   * shop window and their business cards — and no font pairing we ship will
   * ever be it. Set, this replaces the `<h1>` text visually; the name stays in
   * the markup for screen readers and for the search result, because a page
   * whose only identity is a PNG is a page that is invisible to both.
   */
  logoUrl: z.string().regex(SAFE_URL).max(500).nullable().default(null),
  /** Percent of the column the wordmark spans. */
  logoScale: z.number().int().min(25).max(100).default(65),
  /** Overrides "Book now" / "Request a booking". */
  ctaLabel: z.string().trim().max(40).nullable().default(null),
  showInstagram: z.boolean().default(true),
  /** A line above the name. Defaults to the trade — "Tattoo artist". */
  tagline: z.string().trim().max(80).nullable().default(null),
});

export type Header = z.infer<typeof HeaderSchema>;

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

export type PageContent = {
  version: number;
  theme: Theme;
  header: Header;
  sections: Section[];
};

/** What every page rendered before it was customisable. */
export function defaultSections(): Section[] {
  return [
    { id: "portfolio", type: "portfolio", enabled: true, band: "none", title: null },
    { id: "services", type: "services", enabled: true, band: "none", title: null },
  ];
}

export const DEFAULT_CONTENT: PageContent = {
  version: CONTENT_VERSION,
  theme: DEFAULT_THEME,
  header: HeaderSchema.parse({}),
  sections: defaultSections(),
};

/**
 * Reads `Page.contentJson`. Never throws: an unparseable page must still
 * render, because the alternative is an artist's live link going blank over a
 * bad character in a caption.
 */
export function parseContent(input: unknown): PageContent {
  if (!input || typeof input !== "object") return DEFAULT_CONTENT;
  const raw = input as Record<string, unknown>;

  const sections = Array.isArray(raw.sections)
    ? raw.sections
        .map((section) => SectionSchema.safeParse(section))
        .flatMap((result) => (result.success ? [result.data] : []))
    : [];

  const header = HeaderSchema.safeParse(raw.header ?? {});

  return normalizeContent({
    version: CONTENT_VERSION,
    theme: parseTheme(raw.theme),
    header: header.success ? header.data : DEFAULT_CONTENT.header,
    sections: sections.length > 0 ? sections : defaultSections(),
  });
}

/**
 * Repairs a section list into something renderable: unique ids, one of each
 * singleton, and the live blocks always present.
 *
 * Portfolio and services are re-appended (disabled if they were removed on
 * purpose is not a thing — hiding is `enabled: false`) because a page that has
 * lost its service menu has lost the product. Editors can hide them; they
 * cannot delete them.
 */
export function normalizeContent(content: PageContent): PageContent {
  const seenIds = new Set<string>();
  const seenSingletons = new Set<SectionType>();
  const sections: Section[] = [];

  for (const section of content.sections) {
    if (SINGLETON_TYPES.includes(section.type)) {
      if (seenSingletons.has(section.type)) continue;
      seenSingletons.add(section.type);
    }
    let id = section.id;
    while (seenIds.has(id)) id = `${id}-`;
    seenIds.add(id);
    sections.push({ ...section, id });
  }

  for (const type of SINGLETON_TYPES) {
    if (!seenSingletons.has(type)) {
      sections.push({ id: type, type, enabled: true, band: "none", title: null } as Section);
    }
  }

  return { ...content, version: CONTENT_VERSION, sections };
}

/**
 * Drops repeater rows that have been started but not finished.
 *
 * Tapping "Add a link" creates an empty row, and the artist then types into it
 * — so a blank row is a normal intermediate state of the editor, not
 * corruption. It must not reach the database (a link with no label renders as
 * nothing), and it must not fail validation either: this is called on the way
 * to an autosave, and a throw there would wedge the editor mid-word.
 */
function pruneIncomplete(sections: Section[]): Section[] {
  return sections.map((section) => {
    if (section.type === "links") {
      return { ...section, items: section.items.filter((i) => i.label.trim() && i.url.trim()) };
    }
    if (section.type === "faq") {
      return { ...section, items: section.items.filter((i) => i.q.trim()) };
    }
    if (section.type === "pricelist") {
      // A price row needs a label; a heading row needs nothing else. A row with
      // a price and no label is the half-typed state, and renders as a stray
      // "$85" floating in a list.
      return { ...section, rows: section.rows.filter((r) => r.label.trim()) };
    }
    return section;
  });
}

/** Serialises for the database. Validates on the way out, so a draft that
 *  somehow went bad in the browser cannot be persisted. */
export function serializeContent(content: PageContent): PageContent {
  return normalizeContent({
    version: CONTENT_VERSION,
    theme: ThemeSchema.parse(content.theme),
    header: HeaderSchema.parse(content.header),
    sections: pruneIncomplete(content.sections).map((s) => SectionSchema.parse(s)),
  });
}

// ---------------------------------------------------------------------------
// Editing (pure — the editor's undo story is "these all return new objects")
// ---------------------------------------------------------------------------

let counter = 0;

export function newSectionId(type: SectionType): string {
  counter += 1;
  return `${type}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function blankSection(type: SectionType): Section {
  const id = newSectionId(type);
  const band = "none" as const;
  switch (type) {
    case "text":
      return { id, type, enabled: true, band, title: "About", body: "" };
    case "links":
      return { id, type, enabled: true, band, title: "Links", items: [] };
    case "faq":
      return {
        id,
        type,
        enabled: true,
        band,
        title: "Good to know",
        items: [{ q: "Do you take walk-ins?", a: "" }],
      };
    case "quote":
      return { id, type, enabled: true, band, text: "", attribution: null };
    case "announcement":
      return { id, type, enabled: true, band, text: "Books are open for autumn", emoji: "📣" };
    case "divider":
      return { id, type, enabled: true, band, style: "line" };
    case "pricelist":
      // Seeded with a category and one row rather than empty: an empty repeater
      // gives no clue that a heading row is a different thing from a price row,
      // and this shape teaches it in one glance.
      return {
        id,
        type,
        enabled: true,
        band,
        title: "Price list",
        rows: [
          { kind: "heading", label: "Haircuts", price: "" },
          { kind: "item", label: "Women's cut", price: "$130" },
        ],
        footnote: "",
      };
    case "image":
      return { id, type, enabled: true, band, url: null, caption: null, aspect: "wide", fullBleed: true };
    default:
      return { id: type, type, enabled: true, band, title: null } as Section;
  }
}

export function moveSection(sections: Section[], id: string, direction: -1 | 1): Section[] {
  const index = sections.findIndex((s) => s.id === id);
  const target = index + direction;
  if (index === -1 || target < 0 || target >= sections.length) return sections;

  const next = [...sections];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function removeSection(sections: Section[], id: string): Section[] {
  const section = sections.find((s) => s.id === id);
  // Live blocks are hidden, never removed — see normalizeContent.
  if (!section || SINGLETON_TYPES.includes(section.type)) return sections;
  return sections.filter((s) => s.id !== id);
}

export function updateSection(
  sections: Section[],
  id: string,
  patch: Partial<Section>
): Section[] {
  return sections.map((s) => (s.id === id ? ({ ...s, ...patch } as Section) : s));
}

/**
 * Normalises a link an artist typed. They paste `instagram.com/x`, type
 * `@name`, or write out an email — all three have to become something a phone
 * will actually open.
 */
export function resolveLinkUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  // Anything carrying an explicit scheme is allowed through only if it is one
  // of the three a phone should open. `javascript:` and `data:` in an
  // artist-controlled href are stored XSS against every visitor to their page,
  // and this is the only place a link becomes an href.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    return /^(https?:\/\/|mailto:|tel:)/i.test(value) ? value : null;
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;

  // A phone number, however they punctuated it.
  if (/^[+(\d][\d\s().+-]{6,}$/.test(value)) {
    const digits = value.replace(/[^\d+]/g, "");
    if (digits.replace(/\D/g, "").length >= 7) return `tel:${digits}`;
  }

  if (value.startsWith("@")) return `https://instagram.com/${value.slice(1)}`;
  if (value.startsWith("/")) return value;
  return `https://${value}`;
}
