import type { Config } from "tailwindcss";

/**
 * Colours are CSS variables rather than literals so a page can later be themed
 * per artist — every shop has its own branding, and that is a paid-tier lever.
 */
const config: Config = {
  // lib is in here because a page theme resolves to class names, not just to
  // CSS variables — buttonClass() and AVATAR_CLASS in lib/page/theme.ts are the
  // only source of `border-2`, `rounded-[28%]` and friends. Leave lib out and
  // those styles are silently absent from the stylesheet at runtime.
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--canvas) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        raised: "rgb(var(--raised) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        "line-strong": "rgb(var(--line-strong) / <alpha-value>)",

        ink: "rgb(var(--ink) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        faint: "rgb(var(--faint) / <alpha-value>)",

        accent: "rgb(var(--accent) / <alpha-value>)",
        "accent-strong": "rgb(var(--accent-strong) / <alpha-value>)",
        "accent-ink": "rgb(var(--accent-ink) / <alpha-value>)",

        good: "rgb(var(--good) / <alpha-value>)",
        warn: "rgb(var(--warn) / <alpha-value>)",
        bad: "rgb(var(--bad) / <alpha-value>)",
      },
      fontFamily: {
        display: ["var(--font-display)", "ui-serif", "Georgia", "serif"],
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        // Resolved per page from the artist's chosen pair — see themeStyle().
        // Falls back to the product faces when no theme is in scope.
        "page-display": ["var(--page-display, var(--font-display))", "ui-serif", "serif"],
        "page-body": ["var(--page-body, var(--font-sans))", "ui-sans-serif", "sans-serif"],
      },
      fontSize: {
        display: ["var(--t-display)", { lineHeight: "1.02", letterSpacing: "-0.03em" }],
        title: ["var(--t-title)", { lineHeight: "1.1", letterSpacing: "-0.025em" }],
        heading: ["var(--t-heading)", { lineHeight: "1.25", letterSpacing: "-0.012em" }],
        body: ["var(--t-body)", { lineHeight: "1.55" }],
        small: ["var(--t-small)", { lineHeight: "1.45" }],
        micro: ["var(--t-micro)", { lineHeight: "1.4" }],
      },
      borderRadius: {
        card: "var(--r-card)",
        field: "var(--r-field)",
      },
      letterSpacing: {
        eyebrow: "0.18em",
      },
      transitionTimingFunction: {
        out: "var(--ease)",
      },
      backdropBlur: {
        bar: "14px",
      },
    },
  },
  plugins: [],
};

export default config;
