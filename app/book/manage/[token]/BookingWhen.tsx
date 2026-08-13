"use client";

import { formatFullDateTime, zoneAbbreviation, zonesAgree } from "@/lib/timezone";
import { useViewerTimeZone } from "@/components/useViewerTimeZone";

/**
 * When the booking is — in the CLIENT's timezone, labelled, and with the
 * artist's local time spelled out when the two differ.
 *
 * A confirmation that says "2:00pm" without a zone is how a travel client or a
 * guest-spot booking becomes a no-show.
 */
export function BookingWhen({
  startsAtIso,
  calendarTimezone,
}: {
  startsAtIso: string | null;
  calendarTimezone: string;
}) {
  const viewerZone = useViewerTimeZone();

  if (!startsAtIso) {
    return (
      <div className="flex items-baseline justify-between gap-4 border-b border-line py-4">
        <dt className="text-[13px] text-faint">When</dt>
        <dd className="text-right text-[14.5px] text-muted">Not scheduled yet</dd>
      </div>
    );
  }

  const instant = new Date(startsAtIso);
  const zone = viewerZone ?? calendarTimezone;
  const differs = !zonesAgree(instant, zone, calendarTimezone);

  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-4">
      <dt className="text-[13px] text-faint">When</dt>
      <dd className="text-right">
        <span className="text-[14.5px]">{formatFullDateTime(instant, zone)}</span>
        <span className="tabular ml-1.5 text-[12.5px] text-faint">
          {zoneAbbreviation(instant, zone)}
        </span>
        {differs && (
          <span className="mt-1 block text-[12.5px] text-muted">
            {formatFullDateTime(instant, calendarTimezone)}{" "}
            {zoneAbbreviation(instant, calendarTimezone)} for the artist
          </span>
        )}
      </dd>
    </div>
  );
}
