"use client";

import { useMemo, useState } from "react";
import { dayKey, formatTime, zoneAbbreviation, zonesAgree } from "@/lib/timezone";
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
 * Times, in the VIEWER's timezone, labelled.
 *
 * A day rail across the top rather than one long scroll of every slot: a busy
 * artist can have 200 openings in a month, and a list of 200 times is not a
 * choice, it is a wall. People pick a day first and a time second, so the UI
 * asks in that order.
 *
 * Server-renders in the artist's zone and switches to the viewer's after
 * hydration — resolving the browser zone during render would cause a mismatch,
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

  // Follow the selection when one exists, so returning from an error keeps
  // the picker where the client left it.
  const selectedDay = selected ? dayKey(new Date(selected), zone) : null;
  const [openDay, setOpenDay] = useState<string | null>(null);
  const activeDay = openDay ?? selectedDay ?? days[0]?.[0] ?? null;

  if (slots.length === 0) {
    return (
      <p className="rounded-[var(--corner)] border border-line px-4 py-6 text-center text-[14px] text-muted">
        No times available in the next few weeks. Try messaging the artist directly.
      </p>
    );
  }

  const first = new Date(slots[0]);
  const differs = !zonesAgree(first, zone, calendarTimezone);
  const times = days.find(([key]) => key === activeDay)?.[1] ?? [];

  return (
    <div>
      {/* Day rail. Horizontal scroll keeps a month of availability to one row
          instead of pushing the times below the fold. */}
      <div className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex gap-2 pb-1">
          {days.map(([key, instants]) => {
            const isActive = key === activeDay;
            const d = instants[0];
            return (
              <button
                key={key}
                type="button"
                onClick={() => setOpenDay(key)}
                aria-pressed={isActive}
                className={`flex w-[62px] shrink-0 flex-col items-center gap-0.5 rounded-[var(--corner)] border py-2.5 transition-colors duration-200 ease-out ${
                  isActive
                    ? "border-accent bg-accent/15 text-ink"
                    : "border-line text-muted active:border-line-strong"
                }`}
              >
                <span className="text-[10px] uppercase tracking-eyebrow">
                  {new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(d)}
                </span>
                <span className="tabular text-[17px] font-medium leading-none text-ink">
                  {new Intl.DateTimeFormat("en-US", { timeZone: zone, day: "numeric" }).format(d)}
                </span>
                <span className="text-[10px] text-faint">{instants.length}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        {times.map((instant) => {
          const iso = instant.toISOString();
          const isSelected = selected === iso;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              aria-pressed={isSelected}
              className={`tabular rounded-[var(--corner)] py-3 text-[14px] transition-all duration-200 ease-out active:scale-[0.97] ${
                isSelected
                  ? "bg-accent font-medium text-accent-ink"
                  : "border border-line text-ink active:border-line-strong"
              }`}
            >
              {formatTime(instant, zone)}
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-[12.5px] text-faint">
        Times shown in {zoneAbbreviation(first, zone)}
        {viewerZone ? " — your local time" : ""}.
        {differs && (
          <>
            {" "}
            The artist is in {zoneAbbreviation(first, calendarTimezone)}; you&rsquo;re booking the
            same moment.
          </>
        )}
      </p>
    </div>
  );
}
