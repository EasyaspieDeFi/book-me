"use client";

import { useState, useTransition } from "react";
import { SlotPicker } from "@/components/SlotPicker";
import { cancelBooking, rescheduleBooking } from "./actions";

type Props = {
  token: string;
  /** An inquiry can be withdrawn even though it has no time to move. */
  canCancel: boolean;
  canReschedule: boolean;
  slots: string[];
  calendarTimezone: string;
  depositTerms: string | null;
  hasDeposit: boolean;
};

export function ManageBookingClient({
  token,
  canCancel,
  canReschedule,
  slots,
  calendarTimezone,
  depositTerms,
  hasDeposit,
}: Props) {
  const [mode, setMode] = useState<"idle" | "reschedule" | "confirm-cancel">("idle");
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!canCancel && !canReschedule) return null;

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) setMode("idle");
      else setError(result.error);
    });
  }

  if (mode === "reschedule") {
    return (
      <div className="mt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">Pick a new time</h2>
          <button
            type="button"
            onClick={() => setMode("idle")}
            className="text-[13px] text-muted underline underline-offset-4"
          >
            Back
          </button>
        </div>

        <div className="mt-4">
          <SlotPicker
            slots={slots}
            calendarTimezone={calendarTimezone}
            selected={selected}
            onSelect={setSelected}
          />
        </div>

        {error && <p className="mt-4 text-[13.5px] text-red-400">{error}</p>}

        <button
          type="button"
          disabled={!selected || pending}
          onClick={() => selected && run(() => rescheduleBooking(token, selected))}
          className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out disabled:opacity-40"
        >
          {pending ? "Moving…" : "Confirm new time"}
        </button>
      </div>
    );
  }

  if (mode === "confirm-cancel") {
    return (
      <div className="mt-8 rounded-2xl border border-line p-5">
        <h2 className="text-[15px] font-medium">Cancel this booking?</h2>

        {/* The terms captured at booking time, shown back verbatim. A client
            who paid a deposit deserves to see what they agreed to before they
            give up the slot. */}
        {hasDeposit && (
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            {/* Resolved by the server against lib/booking/terms, so this is the
                same string stored on the booking as dispute evidence. */}
            {depositTerms}
          </p>
        )}

        {error && <p className="mt-4 text-[13.5px] text-red-400">{error}</p>}

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => cancelBooking(token))}
            className="h-11 flex-1 rounded-full border border-red-400/40 text-[14px] font-medium text-red-400 transition-colors duration-200 ease-out disabled:opacity-40"
          >
            {pending ? "Cancelling…" : "Yes, cancel"}
          </button>
          <button
            type="button"
            onClick={() => setMode("idle")}
            className="h-11 flex-1 rounded-full bg-accent text-[14px] font-medium text-accent-ink"
          >
            Keep it
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-8 flex gap-2.5">
      {canReschedule && (
        <button
          type="button"
          onClick={() => setMode("reschedule")}
          className="h-12 flex-1 rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out active:opacity-85"
        >
          Reschedule
        </button>
      )}
      {canCancel && (
        <button
          type="button"
          onClick={() => setMode("confirm-cancel")}
          className={
            canReschedule
              ? "h-12 flex-1 rounded-full border border-line text-[15px] font-medium transition-colors duration-200 ease-out active:border-muted"
              : "h-12 flex-1 rounded-full border border-line text-[15px] font-medium text-muted transition-colors duration-200 ease-out active:border-muted"
          }
        >
          {canReschedule ? "Cancel" : "Withdraw request"}
        </button>
      )}
    </div>
  );
}
