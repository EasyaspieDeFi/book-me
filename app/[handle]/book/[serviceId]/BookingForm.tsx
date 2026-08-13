"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlotPicker } from "@/components/SlotPicker";
import { formatCents } from "@/lib/money";
import { createInquiry, createInstantBooking } from "./actions";

type Props = {
  pageSlug: string;
  serviceId: string;
  mode: "INSTANT" | "INQUIRY";
  slots: string[];
  calendarTimezone: string;
  depositCents: number | null;
};

const field =
  "mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] " +
  // 16px minimum: anything smaller makes iOS zoom the whole page on focus.
  "placeholder:text-faint focus:border-muted focus:outline-none";

export function BookingForm({
  pageSlug,
  serviceId,
  mode,
  slots,
  calendarTimezone,
  depositCents,
}: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isInstant = mode === "INSTANT";

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);

    const common = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      phone: String(form.get("phone") ?? ""),
      message: String(form.get("message") ?? ""),
    };

    if (isInstant && !selected) {
      setError("Pick a time first.");
      return;
    }

    startTransition(async () => {
      const result = isInstant
        ? await createInstantBooking(pageSlug, serviceId, { ...common, startsAtIso: selected })
        : await createInquiry(pageSlug, serviceId, {
            ...common,
            placement: String(form.get("placement") ?? ""),
            sizeInches: String(form.get("sizeInches") ?? ""),
            referenceUrl: String(form.get("referenceUrl") ?? ""),
            budgetCents: form.get("budget") ? Math.round(Number(form.get("budget")) * 100) : null,
          });

      if (result.ok) router.push(`/book/manage/${result.manageToken}`);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-8">
      {isInstant && (
        <section className="mb-8">
          <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">Pick a time</h2>
          <div className="mt-4">
            <SlotPicker
              slots={slots}
              calendarTimezone={calendarTimezone}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
        </section>
      )}

      <section>
        <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">
          {isInstant ? "Your details" : "Tell the artist about it"}
        </h2>

        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="text-[13px] text-muted">Name</span>
            <input name="name" required autoComplete="name" className={field} />
          </label>

          <label className="block">
            <span className="text-[13px] text-muted">Email</span>
            <input name="email" type="email" required autoComplete="email" className={field} />
          </label>

          <label className="block">
            <span className="text-[13px] text-muted">Phone (optional)</span>
            <input name="phone" type="tel" autoComplete="tel" className={field} />
          </label>

          {!isInstant && (
            <>
              <label className="block">
                <span className="text-[13px] text-muted">Placement</span>
                <input name="placement" placeholder="left forearm" className={field} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[13px] text-muted">Size</span>
                  <input name="sizeInches" placeholder="6 x 4 in" className={field} />
                </label>
                <label className="block">
                  <span className="text-[13px] text-muted">Budget</span>
                  {/* step="any": HTML5 measures steps from `min`, so a round
                      step silently invalidates most real amounts and the form
                      refuses to submit without showing why. */}
                  <input
                    name="budget"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="800"
                    className={field}
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-[13px] text-muted">Reference link (optional)</span>
                <input
                  name="referenceUrl"
                  type="url"
                  placeholder="https://…"
                  className={field}
                />
                <span className="mt-1.5 block text-[12px] text-faint">
                  Photo upload is coming — for now paste a link to your references.
                </span>
              </label>
            </>
          )}

          <label className="block">
            <span className="text-[13px] text-muted">
              {isInstant ? "Anything else? (optional)" : "Your idea"}
            </span>
            <textarea name="message" rows={4} className={field} />
          </label>
        </div>
      </section>

      {depositCents !== null && depositCents > 0 && (
        <p className="mt-6 rounded-xl border border-line px-4 py-3.5 text-[13.5px] leading-relaxed text-muted">
          A {formatCents(depositCents)} deposit holds this{" "}
          {isInstant ? "slot" : "booking once quoted"}. You&rsquo;ll get payment details on the next
          screen.
        </p>
      )}

      {error && <p className="mt-5 text-[13.5px] text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out disabled:opacity-40"
      >
        {pending ? "Sending…" : isInstant ? "Request this time" : "Send inquiry"}
      </button>
    </form>
  );
}
