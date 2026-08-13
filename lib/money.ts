/**
 * Money is stored as integer cents everywhere. These helpers are the only
 * place it becomes a string, so prices render identically across the app.
 */

export function formatCents(cents: number): string {
  const dollars = cents / 100;
  // Whole dollars render as "$150", not "$150.00" — price lists read better.
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The price line shown on a service card. Returns null when nothing is shown. */
export function formatServicePrice(service: {
  priceMode: "FIXED" | "FROM" | "QUOTE";
  priceCents: number | null;
}): string | null {
  if (service.priceMode === "QUOTE" || service.priceCents === null) return null;
  // A complimentary service reads as "Free", never "$0" — both trades offer
  // free touch-ups and consults, and "$0" looks like a bug on a price list.
  if (service.priceMode === "FIXED" && service.priceCents === 0) return "Free";
  const price = formatCents(service.priceCents);
  return service.priceMode === "FROM" ? `from ${price}` : price;
}

/** Human duration: 45 -> "45 min", 90 -> "1h 30m", 360 -> "6h". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** What a client owes up front, from either a flat amount or a percentage. */
export function resolveDepositCents(service: {
  priceCents: number | null;
  depositCents: number | null;
  depositPercent: number | null;
}): number | null {
  if (service.depositCents !== null) return service.depositCents;
  if (service.depositPercent !== null && service.priceCents !== null) {
    return Math.round((service.priceCents * service.depositPercent) / 100);
  }
  return null;
}
