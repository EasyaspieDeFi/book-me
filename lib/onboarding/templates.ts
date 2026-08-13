import type { Trade } from "@prisma/client";

/**
 * Starter content per trade.
 *
 * This is where the "one product, two trades" bet is actually cashed: the trade
 * chosen at signup seeds a service menu and opening hours, and changes nothing
 * else. It is template data, not a code path — every field here is editable
 * afterwards, and a tattoo artist who wants instant-book hours or a stylist who
 * wants an inquiry service just edits them.
 */

export type ServiceTemplate = {
  name: string;
  description: string | null;
  bookingMode: "INSTANT" | "INQUIRY";
  priceMode: "FIXED" | "FROM" | "QUOTE";
  priceCents: number | null;
  durationMinutes: number;
  depositCents: number | null;
  depositPercent: number | null;
};

export type TradeTemplate = {
  services: ServiceTemplate[];
  /** weekday 0=Sun..6=Sat */
  hours: { weekday: number; startTime: string; endTime: string }[];
  bufferAfterMinutes: number;
  minNoticeHours: number;
  bioPlaceholder: string;
};

const TATTOO: TradeTemplate = {
  services: [
    {
      name: "Flash — small",
      description: "Pick from the current flash sheet. Palm-sized or under.",
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 15000,
      durationMinutes: 60,
      depositCents: 5000,
      depositPercent: null,
    },
    {
      name: "Custom piece",
      description: "Send your idea, references, placement and size. I'll quote you.",
      bookingMode: "INQUIRY",
      priceMode: "QUOTE",
      priceCents: null,
      durationMinutes: 240,
      depositCents: null,
      depositPercent: 20,
    },
    {
      name: "Touch-up",
      description: "Free within 3 months of the original session.",
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 0,
      durationMinutes: 30,
      depositCents: null,
      depositPercent: null,
    },
  ],
  // Tue-Sat is the common shop week; artists rarely open Mondays.
  hours: [2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "11:00", endTime: "19:00" })),
  // Long sessions need reset time between clients.
  bufferAfterMinutes: 15,
  minNoticeHours: 24,
  bioPlaceholder: "Fine-line and blackwork. City, ST. Books open for fall.",
};

const HAIR: TradeTemplate = {
  services: [
    {
      name: "Cut & style",
      description: null,
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 8500,
      durationMinutes: 60,
      depositCents: null,
      depositPercent: null,
    },
    {
      name: "Root touch-up",
      description: null,
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 11000,
      durationMinutes: 90,
      depositCents: 2500,
      depositPercent: null,
    },
    {
      name: "Full balayage",
      description: "Includes toner and blow-dry.",
      bookingMode: "INSTANT",
      priceMode: "FROM",
      priceCents: 28000,
      durationMinutes: 210,
      depositCents: 5000,
      depositPercent: null,
    },
    {
      name: "Colour correction",
      description: "Box dye, banding, or a colour that went wrong. Consult first.",
      bookingMode: "INQUIRY",
      priceMode: "QUOTE",
      priceCents: null,
      durationMinutes: 300,
      depositCents: null,
      depositPercent: 25,
    },
  ],
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, startTime: "09:00", endTime: "17:00" })),
  bufferAfterMinutes: 0,
  minNoticeHours: 12,
  bioPlaceholder: "Colour specialist — balayage, corrections, curly cuts. City, ST.",
};

const NAILS: TradeTemplate = {
  services: [
    {
      name: "Gel manicure",
      description: null,
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 5500,
      durationMinutes: 60,
      depositCents: null,
      depositPercent: null,
    },
    {
      // The 2-3 week loop. Tighter than hair's rebooking cadence, and the
      // single biggest source of repeat work in this trade.
      name: "Fill / rebalance",
      description: "Every 2-3 weeks to keep a set looking new.",
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 6000,
      durationMinutes: 75,
      depositCents: null,
      depositPercent: null,
    },
    {
      name: "Acrylic full set",
      description: "Shape and length of your choice.",
      bookingMode: "INSTANT",
      priceMode: "FROM",
      priceCents: 8500,
      durationMinutes: 120,
      depositCents: 2500,
      depositPercent: null,
    },
    {
      name: "Soak-off & removal",
      description: "Book alongside a new set if you're coming out of another.",
      bookingMode: "INSTANT",
      priceMode: "FIXED",
      priceCents: 2000,
      durationMinutes: 30,
      depositCents: null,
      depositPercent: null,
    },
    {
      // Long art appointments are where no-shows actually hurt, so this is the
      // one that carries a percentage deposit.
      name: "Custom art set",
      description: "Send your inspo and I'll quote the set.",
      bookingMode: "INQUIRY",
      priceMode: "QUOTE",
      priceCents: null,
      durationMinutes: 180,
      depositCents: null,
      depositPercent: 25,
    },
  ],
  hours: [2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "10:00", endTime: "18:00" })),
  // Enough to clear dust and reset the station between clients.
  bufferAfterMinutes: 10,
  minNoticeHours: 12,
  bioPlaceholder: "Gel, acrylics and hand-painted art. City, ST.",
};

const TEMPLATES: Record<Trade, TradeTemplate> = {
  TATTOO,
  HAIR,
  NAILS,
};

export function templateFor(trade: Trade): TradeTemplate {
  return TEMPLATES[trade];
}
