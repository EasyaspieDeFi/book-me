import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The palette is dark and the smallest text (deposit amounts, durations) uses
 * the lowest-contrast colour on the page. That is exactly the combination a
 * designer eyeballs and gets wrong, so it is asserted instead.
 *
 * Reads globals.css rather than hardcoding values, so the test fails if
 * someone darkens a variable later.
 */

const css = readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");

function readVar(name: string): [number, number, number] {
  const match = css.match(new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`));
  if (!match) throw new Error(`--${name} not found in globals.css`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(fg: [number, number, number], bg: [number, number, number]): number {
  const a = relativeLuminance(fg);
  const b = relativeLuminance(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const AA_NORMAL = 4.5;

describe("palette contrast (WCAG AA)", () => {
  const canvas = readVar("canvas");
  const surface = readVar("surface");

  it.each([
    ["ink", "canvas"],
    ["muted", "canvas"],
    ["faint", "canvas"],
    ["faint", "surface"],
    ["ink", "surface"],
    ["muted", "surface"],
  ])("%s on %s meets 4.5:1", (fg, bg) => {
    const background = bg === "canvas" ? canvas : surface;
    expect(contrast(readVar(fg), background)).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("the primary button's label is readable on its own fill", () => {
    expect(contrast(readVar("accent-ink"), readVar("accent"))).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});
