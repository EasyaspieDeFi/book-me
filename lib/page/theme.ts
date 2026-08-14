import { z } from "zod";

/**
 * Page themes.
 *
 * The whole product runs on CSS variables (see tailwind.config.ts), so theming
 * a page is a matter of overriding eight of them on one wrapper element. That
 * is why this file produces a *palette*, not a stylesheet: no per-artist CSS is
 * ever generated, injected, or shipped — the public page carries one inline
 * `style` attribute of colour triplets and Tailwind does the rest.
 *
 * The load-bearing decision here is that an artist picks a **background and an
 * accent**, and everything else — body text, muted captions, hairlines, the
 * label colour on a filled button — is *derived* under a contrast floor. Give a
 * MySpace-grade colour picker to a few hundred people and a meaningful fraction
 * will produce grey-on-grey; deriving the rest means every one of those pages
 * is still readable, and the derivation is asserted in __tests__/theme.test.ts
 * against fuzzed colours rather than eyeballed.
 */

// ---------------------------------------------------------------------------
// Colour maths
// ---------------------------------------------------------------------------

export type Rgb = [number, number, number];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

/** `t` = 0 returns `a`, 1 returns `b`. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

export function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const AA_NORMAL = 4.5;

const NEAR_WHITE: Rgb = [250, 250, 252];
const NEAR_BLACK: Rgb = [14, 14, 18];

/**
 * Body text for a given background.
 *
 * The softened pair is preferred — pure black on pure white flares on an OLED
 * phone in a dim room, which is where these pages get read. But there is a band
 * of mid-tone backgrounds (luminance around 0.19 — muddy olives, dusty roses,
 * mid greys) where *neither* softened ink reaches 4.5:1, and an artist is
 * perfectly capable of picking one. There, contrast wins over taste and the
 * page falls back to true white or true black.
 */
export function readableInk(bg: Rgb): Rgb {
  const soft = contrastRatio(NEAR_WHITE, bg) >= contrastRatio(NEAR_BLACK, bg) ? NEAR_WHITE : NEAR_BLACK;
  if (contrastRatio(soft, bg) >= AA_NORMAL) return soft;

  const pure: Rgb = soft === NEAR_WHITE ? [255, 255, 255] : [0, 0, 0];
  const alternative: Rgb = soft === NEAR_WHITE ? [0, 0, 0] : [255, 255, 255];
  return contrastRatio(pure, bg) >= contrastRatio(alternative, bg) ? pure : alternative;
}

/**
 * Fades `ink` toward `bg` as far as it can without dropping below `minRatio`.
 *
 * This is what makes a secondary text colour safe on *any* background. Walking
 * down from the requested amount rather than solving analytically keeps it
 * obvious: the returned colour is always the most muted one that still passes.
 */
export function fadeToward(ink: Rgb, bg: Rgb, amount: number, minRatio = AA_NORMAL): Rgb {
  for (let t = amount; t > 0; t -= 0.02) {
    const candidate = mix(ink, bg, t);
    if (contrastRatio(candidate, bg) >= minRatio) return candidate;
  }
  return ink;
}

/**
 * Keeps a colour's hue while forcing it over the contrast floor on a given
 * background, by walking it toward that background's text colour.
 *
 * This is for the semantic set — "Confirmed" green, "Deposit needed" amber.
 * They are chosen for meaning rather than for a palette, and the product's
 * values were picked against a near-black ground: mint green on cream is about
 * 1.9:1, which is the status of someone's booking rendered as decoration.
 * Darkening the green keeps it green and makes it readable; swapping it for
 * body text would lose the meaning entirely.
 */
export function contrastify(color: Rgb, bg: Rgb, minRatio = AA_NORMAL): Rgb {
  if (contrastRatio(color, bg) >= minRatio) return color;

  const target = readableInk(bg);
  for (let t = 0.04; t < 1; t += 0.04) {
    const candidate = mix(color, target, t);
    if (contrastRatio(candidate, bg) >= minRatio) return candidate;
  }
  return target;
}

// ---------------------------------------------------------------------------
// Theme shape
// ---------------------------------------------------------------------------

/**
 * Font pairs, not individual fonts. Artists pick a *vibe*; letting them combine
 * any heading face with any body face is a way to make a page worse, and the
 * pairs below are all ones that work.
 */
export const FONT_PAIRS = {
  serif: { label: "Editorial", display: "var(--font-display)", body: "var(--font-sans)" },
  sans: { label: "Clean", display: "var(--font-sans)", body: "var(--font-sans)" },
  grotesk: { label: "Modern", display: "var(--font-grotesk)", body: "var(--font-grotesk)" },
  poster: { label: "Poster", display: "var(--font-poster)", body: "var(--font-sans)" },
  mono: { label: "Terminal", display: "var(--font-mono)", body: "var(--font-mono)" },
  script: { label: "Handwritten", display: "var(--font-script)", body: "var(--font-sans)" },
} as const;

export type FontId = keyof typeof FONT_PAIRS;

/**
 * Letter-spacing for display type.
 *
 * This is the single cheapest lever on how a page reads, and the one salon and
 * atelier sites lean on hardest: the same name set tight is a fashion label and
 * set at 0.24em is a spa. Applied to display type only — body copy tracked out
 * to a quarter of an em is unreadable at 15px on a phone, so the body keeps the
 * face's own metrics whatever is chosen here.
 */
export const TRACKING = {
  tight: { label: "Tight", value: "-0.03em" },
  normal: { label: "Normal", value: "-0.012em" },
  wide: { label: "Wide", value: "0.08em" },
  spaced: { label: "Spaced", value: "0.24em" },
} as const;

export type TrackingId = keyof typeof TRACKING;

export const HEADING_CASES = { normal: "As typed", upper: "UPPERCASE" } as const;

export type HeadingCaseId = keyof typeof HEADING_CASES;

/** Background texture. All CSS — no image requests, nothing to host. */
export const EFFECTS = {
  none: "None",
  grain: "Grain",
  stars: "Stars",
  glow: "Glow",
  stripes: "Stripes",
  checks: "Checks",
  dots: "Dots",
  scanlines: "Scanlines",
} as const;

export type EffectId = keyof typeof EFFECTS;

/**
 * Per-block background bands.
 *
 * A page with one flat ground reads as a list; alternating the ground is what
 * makes a page read as a designed thing with parts. These are the four that are
 * safe on *any* palette, because none of them is a colour — each is derived
 * from the artist's own two, so a band cannot clash with the page it is on.
 */
export const BANDS = {
  none: "None",
  surface: "Soft",
  tint: "Accent",
  invert: "Inverted",
} as const;

export type BandId = keyof typeof BANDS;

export const CORNERS = { sharp: "Sharp", soft: "Soft", round: "Round" } as const;
export const BUTTONS = { pill: "Pill", block: "Block", outline: "Outline" } as const;
export const AVATARS = { circle: "Circle", rounded: "Rounded", square: "Square" } as const;
export const PORTFOLIO_LAYOUTS = { grid: "Grid", stack: "Stack", carousel: "Carousel" } as const;
export const ALIGNMENTS = { left: "Left", center: "Centre" } as const;

/**
 * A URL we are willing to interpolate into `url("…")`. Restricting the
 * character set — no quotes, parens, backslashes or whitespace — is what stops
 * a saved background from carrying arbitrary CSS out of the database and into
 * every visitor's browser.
 */
const SAFE_URL = /^(?:\/[A-Za-z0-9._~\-/]*|https:\/\/[A-Za-z0-9._~\-/:%]+)$/;

const hex = z.string().regex(HEX, "Use a colour like #ff3366");

export const ThemeSchema = z.object({
  preset: z.string().max(40).default("ink"),
  background: hex.default("#0c0c10"),
  /** Set = the background is a gradient from `background` to this. */
  backgroundEnd: hex.nullable().default(null),
  backgroundImage: z.string().regex(SAFE_URL).max(500).nullable().default(null),
  /** 0-100. How far the background photo is knocked back behind the text. */
  backgroundDim: z.number().int().min(0).max(100).default(55),
  effect: z.enum(Object.keys(EFFECTS) as [EffectId, ...EffectId[]]).default("none"),
  accent: hex.default("#9b87ff"),
  font: z.enum(Object.keys(FONT_PAIRS) as [FontId, ...FontId[]]).default("serif"),
  tracking: z.enum(Object.keys(TRACKING) as [TrackingId, ...TrackingId[]]).default("normal"),
  headingCase: z.enum(["normal", "upper"]).default("normal"),
  /** Percent. Scales display type only, so body copy stays at a readable size
   *  however large a name is set. */
  headingScale: z.number().int().min(70).max(160).default(100),
  corners: z.enum(["sharp", "soft", "round"]).default("soft"),
  buttons: z.enum(["pill", "block", "outline"]).default("pill"),
  avatar: z.enum(["circle", "rounded", "square"]).default("circle"),
  portfolioLayout: z.enum(["grid", "stack", "carousel"]).default("grid"),
  align: z.enum(["left", "center"]).default("left"),
});

export type Theme = z.infer<typeof ThemeSchema>;

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

export type Preset = { id: string; label: string; theme: Theme };

function preset(id: string, label: string, theme: Partial<Theme>): Preset {
  return { id, label, theme: ThemeSchema.parse({ ...theme, preset: id }) };
}

/**
 * Ten starting points. A preset is not a mode — tapping one copies its values
 * into the artist's theme, which they then edit freely. There is no "custom vs
 * preset" state to reconcile, and no way to lose your edits by mistapping.
 */
export const PRESETS: Preset[] = [
  preset("ink", "Ink & Bone", {
    background: "#0c0c10",
    accent: "#9b87ff",
    font: "serif",
    effect: "grain",
  }),
  preset("paper", "Studio Paper", {
    background: "#f6f3ec",
    accent: "#1b1b1b",
    font: "serif",
    corners: "sharp",
    buttons: "block",
    avatar: "square",
  }),
  preset("chrome", "Y2K Chrome", {
    background: "#0b1020",
    backgroundEnd: "#3b1e63",
    accent: "#7df9ff",
    font: "grotesk",
    corners: "round",
    effect: "stars",
  }),
  preset("neon", "Neon Salon", {
    background: "#150019",
    backgroundEnd: "#31003f",
    accent: "#ff4ecd",
    font: "grotesk",
    corners: "round",
    effect: "glow",
    align: "center",
  }),
  preset("sunbleached", "Sunbleached", {
    background: "#ffeede",
    backgroundEnd: "#ffcfa6",
    accent: "#c93f16",
    font: "serif",
    corners: "round",
    align: "center",
  }),
  preset("terminal", "Terminal", {
    background: "#06120a",
    accent: "#3dff88",
    font: "mono",
    corners: "sharp",
    buttons: "outline",
    avatar: "square",
    effect: "scanlines",
  }),
  preset("bubblegum", "Bubblegum", {
    background: "#ffe6f4",
    backgroundEnd: "#ffd0e8",
    accent: "#e01f78",
    font: "script",
    corners: "round",
    align: "center",
    effect: "dots",
  }),
  preset("noir", "Noir", {
    background: "#000000",
    accent: "#f5f5f5",
    font: "poster",
    corners: "sharp",
    buttons: "block",
    avatar: "square",
    effect: "stripes",
  }),
  preset("sage", "Sage", {
    background: "#eef1e8",
    accent: "#3f5c46",
    font: "sans",
    corners: "soft",
    portfolioLayout: "stack",
  }),
  preset("starlight", "Starlight", {
    background: "#0a0a1e",
    backgroundEnd: "#1c1b3d",
    accent: "#ffd66b",
    font: "serif",
    corners: "round",
    align: "center",
    effect: "stars",
  }),
];

export const DEFAULT_THEME: Theme = PRESETS[0].theme;

/** Parses stored JSON into a theme, falling back field-by-field rather than
 *  discarding a whole theme because one value went bad. */
export function parseTheme(input: unknown): Theme {
  const direct = ThemeSchema.safeParse(input);
  if (direct.success) return direct.data;

  if (input && typeof input === "object") {
    const partial: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const field = (ThemeSchema.shape as Record<string, z.ZodTypeAny>)[key];
      if (field && field.safeParse(value).success) partial[key] = value;
    }
    const salvaged = ThemeSchema.safeParse(partial);
    if (salvaged.success) return salvaged.data;
  }

  return DEFAULT_THEME;
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

export type Palette = {
  canvas: Rgb;
  surface: Rgb;
  raised: Rgb;
  line: Rgb;
  ink: Rgb;
  muted: Rgb;
  faint: Rgb;
  accent: Rgb;
  accentInk: Rgb;
  good: Rgb;
  warn: Rgb;
  bad: Rgb;
};

/**
 * The product's status colours, as authored in globals.css. Kept in sync by
 * __tests__/theme.test.ts rather than by hand — a themed page re-derives these
 * against the artist's canvas, and it can only do that if it starts from the
 * same values the rest of the product uses.
 */
export const SEMANTIC: Record<"good" | "warn" | "bad", Rgb> = {
  good: [52, 199, 123],
  warn: [232, 178, 62],
  bad: [244, 106, 106],
};

/**
 * Every colour on the page, derived from the two the artist chose.
 *
 * `muted` and `faint` are the ones that matter: they carry service durations
 * and deposit amounts — the smallest text in the product — so both are pinned
 * to the AA floor against the *actual* canvas rather than assumed to be legible
 * because they looked fine on the dark default.
 */
export function paletteFor(theme: Theme): Palette {
  const canvas = hexToRgb(theme.background);
  const accent = hexToRgb(theme.accent);
  const ink = readableInk(canvas);

  return {
    canvas,
    // Cards and wells lift off the ground by moving toward the text colour,
    // so this works on a light background as well as a dark one.
    surface: mix(canvas, ink, 0.07),
    raised: mix(canvas, ink, 0.12),
    line: mix(canvas, ink, 0.18),
    ink,
    muted: fadeToward(ink, canvas, 0.35),
    faint: fadeToward(ink, canvas, 0.5),
    accent,
    // The label on a filled accent button. Derived, because a mid-tone accent
    // takes black and a dark one takes white, and artists pick both.
    accentInk: readableInk(accent),

    // Status colours follow the artist's ground too. The booking and manage
    // screens carry the page's theme, so "Confirmed" and "Deposit needed"
    // render on whatever canvas they chose.
    good: contrastify(SEMANTIC.good, canvas),
    warn: contrastify(SEMANTIC.warn, canvas),
    bad: contrastify(SEMANTIC.bad, canvas),
  };
}

const triplet = (rgb: Rgb) => `${rgb[0]} ${rgb[1]} ${rgb[2]}`;

export const CORNER_RADIUS = { sharp: "0px", soft: "0.9rem", round: "1.75rem" } as const;

/**
 * The inline style that themes a page. Sets the same variable names
 * globals.css defines, so every existing `bg-canvas` / `text-muted` class on
 * the public page repaints with no component changes.
 */
export function themeStyle(theme: Theme): React.CSSProperties {
  const p = paletteFor(theme);
  const fonts = FONT_PAIRS[theme.font];

  return {
    "--canvas": triplet(p.canvas),
    "--surface": triplet(p.surface),
    "--raised": triplet(p.raised),
    "--line": triplet(p.line),
    "--line-strong": triplet(mix(p.canvas, p.ink, 0.3)),
    "--ink": triplet(p.ink),
    "--muted": triplet(p.muted),
    "--faint": triplet(p.faint),
    "--accent": triplet(p.accent),
    "--accent-ink": triplet(p.accentInk),
    "--good": triplet(p.good),
    "--warn": triplet(p.warn),
    "--bad": triplet(p.bad),
    "--corner": CORNER_RADIUS[theme.corners],
    "--page-display": fonts.display,
    "--page-body": fonts.body,
    "--page-tracking": TRACKING[theme.tracking].value,
    "--page-case": theme.headingCase === "upper" ? "uppercase" : "none",
    // Unitless, so a size can be written `calc(34px * var(--page-scale))`.
    "--page-scale": String(theme.headingScale / 100),
    color: `rgb(${triplet(p.ink)})`,
    fontFamily: fonts.body,
  } as React.CSSProperties;
}

/**
 * The style for one block's background band.
 *
 * `invert` is the interesting one: rather than painting a dark rectangle, it
 * re-runs the whole derivation with the page's *ink* as the ground and hands
 * back a full set of variables. That means everything inside an inverted band —
 * hairlines, muted captions, the "Deposit needed" amber, the label on a button
 * — is re-derived against the ground it is actually sitting on, so the band
 * cannot produce the one thing a colour-flip normally produces, which is text
 * the same colour as the thing behind it.
 */
export function bandStyle(theme: Theme, band: BandId): React.CSSProperties | undefined {
  const p = paletteFor(theme);

  switch (band) {
    case "none":
      return undefined;
    case "surface":
      return { backgroundColor: `rgb(${triplet(p.surface)})` };
    case "tint":
      return { backgroundColor: `rgb(${triplet(p.accent)} / 0.12)` };
    case "invert": {
      const flipped = themeStyle({ ...theme, background: rgbToHex(p.ink), backgroundEnd: null });
      return { ...flipped, backgroundColor: `rgb(${triplet(p.ink)})` };
    }
  }
}

/**
 * The background stack, as a style object for one fixed layer behind the page.
 *
 * Textures are gradients rather than images on purpose: nearly all traffic
 * arrives in the Instagram in-app browser on mobile data, and a decorative
 * background that costs a request is a decorative background that arrives after
 * the artist's work does.
 */
export function backgroundStyle(theme: Theme): React.CSSProperties {
  const p = paletteFor(theme);

  // Layers are carried as {image, size} pairs rather than assembled into the
  // `background` shorthand: React warns when a shorthand and a longhand
  // (backgroundSize) are set on the same element, and keeping the pairs
  // together is also what stops a texture's tile size from being applied to the
  // photo layer as the list grows.
  const layers: { image: string; size: string }[] = [];
  const push = (image: string, size = "auto") => layers.push({ image, size });

  switch (theme.effect) {
    case "grain":
      // Fractal noise as a data URI: ~250 bytes, no request, and it stops a
      // flat dark background from banding on cheap phone screens.
      push(
        `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='0.32'/%3E%3C/svg%3E")`,
        "120px 120px"
      );
      break;
    case "stars": {
      const star = "240px 240px";
      push(`radial-gradient(1.4px 1.4px at 22% 18%, rgb(${triplet(p.ink)} / 0.85) 50%, transparent 51%)`, star);
      push(`radial-gradient(1.2px 1.2px at 68% 42%, rgb(${triplet(p.ink)} / 0.7) 50%, transparent 51%)`, star);
      push(`radial-gradient(1.6px 1.6px at 44% 76%, rgb(${triplet(p.accent)} / 0.9) 50%, transparent 51%)`, star);
      push(`radial-gradient(1.1px 1.1px at 86% 88%, rgb(${triplet(p.ink)} / 0.6) 50%, transparent 51%)`, star);
      break;
    }
    case "glow":
      push(`radial-gradient(60% 42% at 50% 0%, rgb(${triplet(p.accent)} / 0.35) 0%, transparent 70%)`);
      push(`radial-gradient(50% 35% at 10% 100%, rgb(${triplet(p.accent)} / 0.22) 0%, transparent 70%)`);
      break;
    case "stripes":
      push(
        `repeating-linear-gradient(45deg, rgb(${triplet(p.ink)} / 0.06) 0 10px, transparent 10px 20px)`
      );
      break;
    case "checks":
      push(
        `repeating-conic-gradient(rgb(${triplet(p.ink)} / 0.05) 0% 25%, transparent 0% 50%)`,
        "26px 26px"
      );
      break;
    case "dots":
      push(`radial-gradient(rgb(${triplet(p.accent)} / 0.22) 1.5px, transparent 1.6px)`, "18px 18px");
      break;
    case "scanlines":
      push(
        `repeating-linear-gradient(0deg, rgb(${triplet(p.ink)} / 0.08) 0 1px, transparent 1px 3px)`
      );
      break;
  }

  if (theme.backgroundImage) {
    // The scrim goes on first: CSS paints layer one on top, and the photo has
    // to sit *under* the dimming or the page's text loses its ground.
    const dim = `rgb(${triplet(p.canvas)} / ${theme.backgroundDim / 100})`;
    push(`linear-gradient(${dim}, ${dim})`);
    push(`url("${theme.backgroundImage}")`, "cover");
  }

  // A gradient background is itself a layer, and always the last one.
  if (theme.backgroundEnd) {
    push(`linear-gradient(165deg, ${theme.background} 0%, ${theme.backgroundEnd} 100%)`, "cover");
  }

  const style: React.CSSProperties = { backgroundColor: theme.background };

  if (layers.length > 0) {
    style.backgroundImage = layers.map((l) => l.image).join(", ");
    style.backgroundSize = layers.map((l) => l.size).join(", ");
    if (theme.backgroundImage) style.backgroundPosition = "center";
  }

  return style;
}

/** Tailwind class for a filled primary action in the artist's button style. */
export function buttonClass(theme: Theme): string {
  const shape =
    theme.buttons === "pill"
      ? "rounded-full"
      : theme.buttons === "block"
        ? "rounded-none"
        : "rounded-[var(--corner)]";

  return theme.buttons === "outline"
    ? `${shape} border-2 border-accent bg-transparent text-accent`
    : `${shape} bg-accent text-accent-ink`;
}

export const AVATAR_CLASS = {
  circle: "rounded-full",
  rounded: "rounded-[28%]",
  square: "rounded-none",
} as const;
