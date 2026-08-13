import type { Trade } from "@prisma/client";

/**
 * Everything user-facing about a trade, in one place.
 *
 * This exists because the trade was previously a ternary in four separate
 * files — signup, the share card, and two labels — so adding a third trade
 * silently labelled every nail tech a hair stylist. A record keyed by the enum
 * means the compiler now requires an entry whenever a trade is added.
 */
export type TradeInfo = {
  /** What a person in this trade is called. */
  label: string;
  /** Plural, for prose. */
  plural: string;
  /** One line on the signup picker: what this option gets you. */
  hint: string;
  /** A believable page name, shown as placeholder text. */
  namePlaceholder: string;
};

export const TRADES: Record<Trade, TradeInfo> = {
  TATTOO: {
    label: "Tattoo artist",
    plural: "tattoo artists",
    hint: "Flash, custom pieces, deposits that hold a date",
    namePlaceholder: "Lucy Ink",
  },
  HAIR: {
    label: "Hair stylist",
    plural: "hair stylists",
    hint: "Cuts, colour, corrections, rebooking",
    namePlaceholder: "Salon Mar",
  },
  NAILS: {
    label: "Nail tech",
    plural: "nail techs",
    hint: "Sets, fills, custom art, deposits on long appointments",
    namePlaceholder: "Nails by Rio",
  },
};

/** Signup picker order. */
export const TRADE_ORDER: Trade[] = ["TATTOO", "HAIR", "NAILS"];

export function tradeLabel(trade: Trade): string {
  return TRADES[trade].label;
}

/** "tattoo artists, hair stylists and nail techs" — for running copy. */
export function tradesSentence(): string {
  const names = TRADE_ORDER.map((t) => TRADES[t].plural);
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
