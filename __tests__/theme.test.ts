import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SEMANTIC,
  AA_NORMAL,
  TRACKING,
  bandStyle,
  DEFAULT_THEME,
  PRESETS,
  ThemeSchema,
  backgroundStyle,
  contrastRatio,
  fadeToward,
  hexToRgb,
  paletteFor,
  parseTheme,
  readableInk,
  themeStyle,
} from "@/lib/page/theme";

/**
 * The product's promise is that an artist can pick any background they like and
 * still have a readable page. That promise is only worth as much as this file:
 * the palette is derived, so it is asserted against colours nobody chose rather
 * than against the ten presets someone already eyeballed.
 */

/** Splits a comma-separated background-image list on top-level commas only —
 *  every layer here contains commas of its own inside parentheses. */
function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) {
      layers.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  if (current.trim()) layers.push(current.trim());
  return layers;
}

/** Deterministic pseudo-random colours — a failure has to be reproducible. */
function* fuzzColors(count: number): Generator<string> {
  let seed = 0x2f6e2b1;
  for (let i = 0; i < count; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    yield `#${(seed & 0xffffff).toString(16).padStart(6, "0")}`;
  }
}

describe("derived palette", () => {
  it.each(PRESETS.map((p) => [p.label, p.theme] as const))(
    "%s keeps body, muted and faint text above AA",
    (_label, theme) => {
      const p = paletteFor(theme);
      expect(contrastRatio(p.ink, p.canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(p.muted, p.canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(p.faint, p.canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  );

  it("holds for 200 backgrounds nobody designed for", () => {
    for (const background of fuzzColors(200)) {
      const theme = ThemeSchema.parse({ ...DEFAULT_THEME, background });
      const p = paletteFor(theme);

      expect(contrastRatio(p.ink, p.canvas), `ink on ${background}`).toBeGreaterThanOrEqual(
        AA_NORMAL
      );
      expect(contrastRatio(p.muted, p.canvas), `muted on ${background}`).toBeGreaterThanOrEqual(
        AA_NORMAL
      );
      expect(contrastRatio(p.faint, p.canvas), `faint on ${background}`).toBeGreaterThanOrEqual(
        AA_NORMAL
      );
    }
  });

  it("keeps a button's label readable on any accent", () => {
    for (const accent of fuzzColors(200)) {
      const theme = ThemeSchema.parse({ ...DEFAULT_THEME, accent });
      const p = paletteFor(theme);
      expect(contrastRatio(p.accentInk, p.accent), `label on ${accent}`).toBeGreaterThanOrEqual(
        AA_NORMAL
      );
    }
  });

  it("picks light text on a dark ground and dark text on a light one", () => {
    expect(readableInk(hexToRgb("#000000"))[0]).toBeGreaterThan(200);
    expect(readableInk(hexToRgb("#ffffff"))[0]).toBeLessThan(60);
  });

  it("mutes as far as it can and no further", () => {
    const bg = hexToRgb("#0c0c10");
    const ink = readableInk(bg);
    const muted = fadeToward(ink, bg, 0.35);
    const faint = fadeToward(ink, bg, 0.6);

    expect(contrastRatio(faint, bg)).toBeGreaterThanOrEqual(AA_NORMAL);
    // Fading further has to actually fade: a floor that clamps everything back
    // to full ink would pass the contrast assertions and look wrong.
    expect(contrastRatio(faint, bg)).toBeLessThan(contrastRatio(muted, bg));
  });

  it("keeps status colours readable on the artist's ground", () => {
    // The booking and manage screens carry the page's theme, so "Confirmed"
    // and "Deposit needed" land on whatever canvas the artist picked. The
    // product's values were chosen against near-black: mint on cream is ~1.9:1.
    for (const background of fuzzColors(120)) {
      const p = paletteFor(ThemeSchema.parse({ ...DEFAULT_THEME, background }));
      for (const tone of ["good", "warn", "bad"] as const) {
        expect(contrastRatio(p[tone], p.canvas), `${tone} on ${background}`).toBeGreaterThanOrEqual(
          AA_NORMAL
        );
      }
    }
  });

  it("keeps a status colour recognisable rather than turning it into body text", () => {
    for (const { label, theme } of PRESETS) {
      const p = paletteFor(theme);
      for (const tone of ["good", "warn", "bad"] as const) {
        expect(p[tone], `${tone} on ${label}`).not.toEqual(p.ink);
      }
      // Green must still read as green: darkening for contrast is fine,
      // desaturating it into the text colour is not.
      expect(p.good[1]).toBeGreaterThan(p.good[0]);
      expect(p.good[1]).toBeGreaterThan(p.good[2]);
    }
  });

  it("starts from the same status colours the rest of the product uses", () => {
    // paletteFor derives these; globals.css declares them. If the two drift,
    // a themed page and a product page disagree about what "confirmed" is.
    const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
    for (const [name, rgb] of Object.entries(SEMANTIC)) {
      const match = css.match(new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`));
      expect(match, `--${name} in globals.css`).toBeTruthy();
      expect([Number(match![1]), Number(match![2]), Number(match![3])]).toEqual(rgb);
    }
  });

  it("surfaces lift away from the canvas in both directions", () => {
    const dark = paletteFor(ThemeSchema.parse({ ...DEFAULT_THEME, background: "#000000" }));
    const light = paletteFor(ThemeSchema.parse({ ...DEFAULT_THEME, background: "#ffffff" }));

    expect(dark.surface[0]).toBeGreaterThan(dark.canvas[0]);
    expect(light.surface[0]).toBeLessThan(light.canvas[0]);
  });
});

describe("theme parsing", () => {
  it("falls back to the default for junk", () => {
    expect(parseTheme(null)).toEqual(DEFAULT_THEME);
    expect(parseTheme("nope")).toEqual(DEFAULT_THEME);
    expect(parseTheme(42)).toEqual(DEFAULT_THEME);
  });

  it("keeps the good fields when one has gone bad", () => {
    const theme = parseTheme({ background: "#123456", accent: "not-a-colour", font: "mono" });
    expect(theme.background).toBe("#123456");
    expect(theme.font).toBe("mono");
    expect(theme.accent).toBe(DEFAULT_THEME.accent);
  });

  it("rejects a colour that isn't a hex triplet", () => {
    // The value is interpolated into a style attribute, so anything that is not
    // six hex digits is a potential escape from it.
    expect(ThemeSchema.safeParse({ background: "red" }).success).toBe(false);
    expect(ThemeSchema.safeParse({ background: "#fff" }).success).toBe(false);
    expect(
      ThemeSchema.safeParse({ background: '#000"><script>alert(1)</script>' }).success
    ).toBe(false);
  });

  it("rejects a background image that could carry CSS out of the database", () => {
    const bad = [
      'https://x.test/a.jpg");background:url(evil',
      "javascript:alert(1)",
      "https://x.test/a.jpg') no-repeat",
      "http://x.test/a.jpg", // http would be a mixed-content warning on a live page
    ];
    for (const backgroundImage of bad) {
      expect(ThemeSchema.safeParse({ backgroundImage }).success, backgroundImage).toBe(false);
    }
    expect(ThemeSchema.safeParse({ backgroundImage: "/media/abc/def-cover.jpg" }).success).toBe(
      true
    );
    expect(ThemeSchema.safeParse({ backgroundImage: "https://cdn.test/a.jpg" }).success).toBe(true);
  });
});

describe("rendered style", () => {
  it("emits every variable the public page paints from", () => {
    const style = themeStyle(DEFAULT_THEME) as Record<string, string>;
    for (const name of [
      "--canvas",
      "--surface",
      "--line",
      "--ink",
      "--muted",
      "--faint",
      "--accent",
      "--accent-ink",
      "--corner",
    ]) {
      expect(style[name], name).toBeTruthy();
    }
    // "r g b" triplets, because Tailwind composes them with an alpha channel.
    expect(style["--canvas"]).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
  });

  it("layers a texture over the base colour without dropping it", () => {
    const theme = ThemeSchema.parse({ ...DEFAULT_THEME, effect: "stars" });
    const style = backgroundStyle(theme);
    expect(String(style.backgroundImage)).toContain("radial-gradient");
    expect(style.backgroundColor).toBe(theme.background);
    // Longhands only: React warns when `background` and `backgroundSize` are
    // set together, and the warning is a real repaint bug in the editor.
    expect(style).not.toHaveProperty("background");
  });

  it("gives every layer its own size, so a tile never scales the photo", () => {
    const theme = ThemeSchema.parse({
      ...DEFAULT_THEME,
      effect: "stars",
      backgroundImage: "/media/x/y-background.jpg",
    });
    const style = backgroundStyle(theme);
    const images = splitLayers(String(style.backgroundImage));
    const sizes = String(style.backgroundSize).split(",");

    // A short size list does not error in CSS — it repeats, silently scaling
    // the photo to a texture's tile. So the counts have to match exactly.
    expect(sizes).toHaveLength(images.length);
    expect(images[images.length - 1]).toContain("url(");
    expect(sizes[sizes.length - 1].trim()).toBe("cover");
  });

  it("puts the photo under a dimming layer, never over it", () => {
    const theme = ThemeSchema.parse({
      ...DEFAULT_THEME,
      backgroundImage: "/media/x/y-background.jpg",
      backgroundDim: 70,
    });
    const image = String(backgroundStyle(theme).backgroundImage);
    const photo = image.indexOf('url("/media/x/y-background.jpg")');
    const scrim = image.lastIndexOf("linear-gradient(rgb(", photo);

    // CSS paints the first layer on top, so the scrim has to precede the photo.
    expect(photo).toBeGreaterThan(-1);
    expect(scrim).toBeGreaterThan(-1);
    expect(scrim).toBeLessThan(photo);
    expect(image).toContain("0.7");
  });

  it("keeps a gradient behind the texture", () => {
    const theme = ThemeSchema.parse({
      ...DEFAULT_THEME,
      background: "#0b1020",
      backgroundEnd: "#3b1e63",
      effect: "dots",
    });
    const image = String(backgroundStyle(theme).backgroundImage);
    expect(image.indexOf("radial-gradient")).toBeLessThan(image.indexOf("linear-gradient(165deg"));
    expect(image).toContain("#3b1e63");
  });
});

describe("display typography", () => {
  it("carries tracking, case and scale as variables the page can compose", () => {
    const style = themeStyle(
      ThemeSchema.parse({ ...DEFAULT_THEME, tracking: "spaced", headingCase: "upper", headingScale: 140 })
    ) as Record<string, string>;

    expect(style["--page-tracking"]).toBe(TRACKING.spaced.value);
    expect(style["--page-case"]).toBe("uppercase");
    // Unitless, because headings size themselves with calc(34px * scale).
    expect(style["--page-scale"]).toBe("1.4");
  });

  it("leaves a page that never touched these looking exactly as it did", () => {
    const style = themeStyle(DEFAULT_THEME) as Record<string, string>;
    expect(style["--page-case"]).toBe("none");
    expect(style["--page-scale"]).toBe("1");
  });
});

describe("background bands", () => {
  it("paints nothing for the default band", () => {
    expect(bandStyle(DEFAULT_THEME, "none")).toBeUndefined();
  });

  it("lifts a soft band off the artist's own ground", () => {
    const style = bandStyle(DEFAULT_THEME, "surface")!;
    const p = paletteFor(DEFAULT_THEME);
    expect(style.backgroundColor).toBe(`rgb(${p.surface.join(" ")})`);
  });

  // The whole point of deriving rather than painting a dark rectangle: an
  // inverted band re-runs the contrast maths against its own ground, so the
  // smallest text in the product is still legible inside it.
  it("keeps body and caption text readable inside an inverted band", () => {
    for (const preset of PRESETS) {
      const style = bandStyle(preset.theme, "invert") as Record<string, string>;
      const rgb = (v: string) => v.split(" ").map(Number) as [number, number, number];

      const canvas = rgb(style["--canvas"]);
      expect(contrastRatio(rgb(style["--ink"]), canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(rgb(style["--muted"]), canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
      expect(contrastRatio(rgb(style["--faint"]), canvas)).toBeGreaterThanOrEqual(AA_NORMAL);
    }
  });

  it("actually flips the ground rather than tinting it", () => {
    const p = paletteFor(DEFAULT_THEME);
    const style = bandStyle(DEFAULT_THEME, "invert")!;
    expect(style.backgroundColor).toBe(`rgb(${p.ink.join(" ")})`);
  });
});
