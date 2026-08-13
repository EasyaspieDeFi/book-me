"use client";

import { useMemo } from "react";
import { dayKey, formatDayHeading, formatTime, zoneAbbreviation, zonesAgree } from "@/lib/timezone";
import { useViewerTimeZone } from "./useViewerTimeZone";

type Props = {
  /** UTC instants, ISO strings — serialisable across the server boundary. */
  slots: string[];
  /** The artist's zone. Used for SSR and as the fallback without JS. */
  calendarTimezone: string;
  selected: string | null;
  onSelect: (iso: string) => void;
};

/**
 * Renders slots in the VIEWER's timezone, labelled.
 *
 * Server-renders in the artist's zone and switches to the viewer's after mount
 * — resolving the browser zone during render would cause a hydration mismatch,
 * and this way the list still works with JavaScript disabled.
 */
export function SlotPicker({ slots, calendarTimezone, selected, onSelect }: Props) {
  const viewerZone = useViewerTimeZone();
  const zone = viewerZone ?? calendarTimezone;

  const days = useMemo(() => {
    const grouped = new Map<string, Date[]>();
    for (const iso of slots) {
      const instant = new Date(iso);
      const key = dayKey(instant, zone);
      const bucket = grouped.get(key);
      if (bucket) bucket.push(instant);
      else grouped.set(key, [instant]);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [slots, zone]);

  if (slots.length === 0) {
    return (
      <p className="rounded-2xl border border-line px-4 py-6 text-center text-[14px] text-muted">
        No times available in the next few weeks.
      </p>
    );
  }

  const first = new Date(slots[0]);
  const differs = !zonesAgree(first, zone, calendarTimezone);

  return (
    <div>
      <p className="text-[12.5px] text-faint">
        Times shown in {zoneAbbreviation(first, zone)}
        {viewerZone ? " — your local time" : ""}
      </p>
      {differs && (
        <p className="mt-1.5 text-[12.5px] text-muted">
          The artist is in {zoneAbbreviation(first, calendarTimezone)}. You&rsquo;re booking the same
          moment, shown in your own time.
        </p>
      )}

      <div className="mt-5 space-y-6">
        {days.map(([key, instants]) => (
          <section key={key}>
            <h3 className="text-[11px] uppercase tracking-eyebrow text-faint">
              {formatDayHeading(instants[0], zone)}
            </h3>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {instants.map((instant) => {
                const iso = instant.toISOString();
                const isSelected = selected === iso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onSelect(iso)}
                    aria-pressed={isSelected}
                    className={
                      isSelected
                        ? "tabular rounded-full bg-accent py-2.5 text-[14px] font-medium text-accent-ink"
                        : "tabular rounded-full border border-line py-2.5 text-[14px] transition-colors duration-200 ease-out active:border-muted"
                    }
                  >
                    {formatTime(instant, zone)}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
