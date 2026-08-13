/**
 * Everything is stored as a UTC instant. These render it, always with an
 * explicit zone attached.
 *
 * The engine has been timezone-correct since it was ported, but a UI that
 * shows "2:00pm" without saying whose 2pm is how a travel client or a guest
 * spot turns into a no-show.
 */

export function formatTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
}

export function formatDayHeading(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(instant);
}

export function formatFullDateTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
}

/** "PDT", "HST" — the short name a person recognises. */
export function zoneAbbreviation(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "short",
  }).formatToParts(instant);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? timeZone;
}

/** "YYYY-MM-DD" in the given zone — used to group slots into days. */
export function dayKey(instant: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD, which sorts lexicographically.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** The viewer's IANA zone, or null when it can't be resolved. */
export function resolveViewerTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Whether two zones show the same wall clock for an instant. Compares offsets
 * rather than names, so America/Los_Angeles and US/Pacific don't produce a
 * spurious "these differ" warning.
 */
export function zonesAgree(instant: Date, a: string, b: string): boolean {
  return formatFullDateTime(instant, a) === formatFullDateTime(instant, b);
}
