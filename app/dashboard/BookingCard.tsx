"use client";

import { useState, useTransition } from "react";
import { formatCents, formatDuration } from "@/lib/money";
import { formatFullDateTime, zoneAbbreviation } from "@/lib/timezone";
import { useViewerTimeZone } from "@/components/useViewerTimeZone";
import { confirmDeposit, quoteInquiry, setBookingStatus } from "./actions";

export type DashboardBooking = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  serviceName: string | null;
  status: string;
  startsAtIso: string | null;
  durationMinutes: number | null;
  depositCents: number | null;
  depositStatus: string;
  paymentMethod: string | null;
  message: string | null;
  placement: string | null;
  sizeInches: string | null;
  budgetCents: number | null;
  referenceUrl: string | null;
  shopTimezone: string;
  /** Includes this booking, so a first-timer is 1. Null before a client links. */
  bookingCount: number | null;
  noShowCount: number;
};

const STATUS_TONE: Record<string, string> = {
  INQUIRY: "text-sky-400",
  QUOTED: "text-sky-400",
  PENDING_DEPOSIT: "text-amber-400",
  CONFIRMED: "text-emerald-400",
  COMPLETED: "text-muted",
  CANCELLED: "text-red-400",
  NO_SHOW: "text-red-400",
};

const STATUS_LABEL: Record<string, string> = {
  INQUIRY: "New inquiry",
  QUOTED: "Quoted",
  PENDING_DEPOSIT: "Awaiting deposit",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
};

export function BookingCard({ booking }: { booking: DashboardBooking }) {
  const viewerZone = useViewerTimeZone();
  const zone = viewerZone ?? booking.shopTimezone;
  const [error, setError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error);
      else setQuoting(false);
    });
  }

  const when = booking.startsAtIso ? new Date(booking.startsAtIso) : null;
  // The client claims they sent it; only the artist can say it arrived.
  const awaitingConfirmation = booking.depositStatus === "CLAIMED";
  const isInquiry = booking.status === "INQUIRY";
  const isLive = !["CANCELLED", "COMPLETED", "NO_SHOW"].includes(booking.status);

  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[16px] font-medium leading-tight">{booking.name}</h3>
          <p className="mt-0.5 text-[13px] text-muted">
            {booking.serviceName ?? "—"}
            {booking.bookingCount !== null && (
              <span className="text-faint">
                {" · "}
                {booking.bookingCount === 1 ? "First time" : `Visit ${booking.bookingCount}`}
              </span>
            )}
          </p>
          {booking.noShowCount > 0 && (
            // The signal the deposit model exists to act on.
            <p className="mt-1 text-[12px] text-amber-400">
              {booking.noShowCount} previous no-show{booking.noShowCount > 1 ? "s" : ""}
            </p>
          )}
        </div>
        <span className={`shrink-0 text-[11px] uppercase tracking-eyebrow ${STATUS_TONE[booking.status] ?? "text-muted"}`}>
          {STATUS_LABEL[booking.status] ?? booking.status}
        </span>
      </div>

      {when && (
        <p className="tabular mt-3 text-[13.5px]">
          {formatFullDateTime(when, zone)}{" "}
          <span className="text-faint">{zoneAbbreviation(when, zone)}</span>
          {booking.durationMinutes && (
            <span className="text-faint"> · {formatDuration(booking.durationMinutes)}</span>
          )}
        </p>
      )}

      {isInquiry && (
        <dl className="mt-3 space-y-1 text-[13px]">
          {booking.placement && <Detail label="Placement" value={booking.placement} />}
          {booking.sizeInches && <Detail label="Size" value={booking.sizeInches} />}
          {booking.budgetCents !== null && (
            <Detail label="Budget" value={formatCents(booking.budgetCents)} />
          )}
          {booking.referenceUrl && (
            <div className="flex gap-2">
              <dt className="text-faint">Reference</dt>
              <dd className="min-w-0 truncate">
                <a
                  href={booking.referenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ink underline underline-offset-4"
                >
                  {booking.referenceUrl}
                </a>
              </dd>
            </div>
          )}
        </dl>
      )}

      {booking.message && (
        <p className="mt-3 rounded-xl bg-surface px-3.5 py-3 text-[13.5px] leading-relaxed text-muted">
          {booking.message}
        </p>
      )}

      <p className="mt-3 text-[12.5px] text-faint">
        {booking.email}
        {booking.phone ? ` · ${booking.phone}` : ""}
      </p>

      {booking.depositCents !== null && booking.depositCents > 0 && (
        <p className="tabular mt-2 text-[13px]">
          Deposit {formatCents(booking.depositCents)} —{" "}
          <span className={awaitingConfirmation ? "text-amber-400" : "text-muted"}>
            {booking.depositStatus === "VERIFIED"
              ? "confirmed"
              : awaitingConfirmation
                ? "client says sent"
                : "not sent"}
          </span>
        </p>
      )}

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

      {/* The action the whole Tier 0 model hangs on: no webhook can do this. */}
      {awaitingConfirmation && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => confirmDeposit(booking.id))}
          className="mt-4 flex h-11 w-full items-center justify-center rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
        >
          {pending ? "Saving…" : `I received the ${formatCents(booking.depositCents ?? 0)}`}
        </button>
      )}

      {isInquiry && !quoting && (
        <button
          type="button"
          onClick={() => setQuoting(true)}
          className="mt-4 flex h-11 w-full items-center justify-center rounded-full border border-line text-[14px] font-medium"
        >
          Send a quote
        </button>
      )}

      {isInquiry && quoting && (
        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            run(() =>
              quoteInquiry({
                bookingId: booking.id,
                priceCents: Math.round(Number(data.get("price")) * 100),
                durationMinutes: Number(data.get("hours")) * 60,
              })
            );
          }}
        >
          <label className="flex-1">
            <span className="text-[12px] text-faint">Price</span>
            {/* step="any", not a round number: HTML5 measures steps from `min`,
                so min="1" step="10" would make 1200 invalid and the form would
                refuse to submit with no visible error. */}
            <input
              name="price"
              type="number"
              min="1"
              step="any"
              required
              className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-[16px] focus:outline-none"
            />
          </label>
          <label className="w-24">
            <span className="text-[12px] text-faint">Hours</span>
            <input
              name="hours"
              type="number"
              min="0.5"
              step="0.5"
              defaultValue="3"
              required
              className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-[16px] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="h-[42px] shrink-0 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink disabled:opacity-40"
          >
            Send
          </button>
        </form>
      )}

      {isLive && !isInquiry && (
        <div className="mt-3 flex gap-2 text-[12.5px]">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => setBookingStatus({ bookingId: booking.id, status: "COMPLETED" }))}
            className="text-muted underline underline-offset-4 disabled:opacity-40"
          >
            Mark done
          </button>
          <span className="text-line">·</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => setBookingStatus({ bookingId: booking.id, status: "NO_SHOW" }))}
            className="text-muted underline underline-offset-4 disabled:opacity-40"
          >
            No-show
          </button>
        </div>
      )}
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="text-faint">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
