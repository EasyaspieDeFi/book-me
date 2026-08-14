"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlotPicker } from "@/components/SlotPicker";
import { formatCents } from "@/lib/money";
import { buttonClass, type Theme } from "@/lib/page/theme";
import { createInquiry, createInstantBooking } from "./actions";

type Props = {
  pageSlug: string;
  serviceId: string;
  mode: "INSTANT" | "INQUIRY";
  slots: string[];
  calendarTimezone: string;
  depositCents: number | null;
  theme: Theme;
};

// 16px minimum on inputs, or iOS zooms the whole page on focus.
const field =
  "mt-1.5 w-full rounded-[var(--corner)] border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint transition-colors duration-200 focus:border-accent focus:outline-none";

const label = "text-[13px] text-muted";

export function BookingForm({
  pageSlug,
  serviceId,
  mode,
  slots,
  calendarTimezone,
  depositCents,
  theme,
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
    <form onSubmit={onSubmit} className="mt-8 pb-24">
      {isInstant && (
        <section className="mb-9">
          <Step n={1} title="Pick a time" />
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
        <Step
          n={isInstant ? 2 : 1}
          title={isInstant ? "Your details" : "Tell the artist about it"}
        />

        <div className="mt-4 space-y-4">
          <label className="block">
            <span className={label}>Name</span>
            <input name="name" required autoComplete="name" className={field} />
          </label>

          <label className="block">
            <span className={label}>Email</span>
            <input name="email" type="email" required autoComplete="email" className={field} />
            <span className="mt-1.5 block text-[12px] text-faint">
              Your confirmation and any changes go here.
            </span>
          </label>

          <label className="block">
            <span className={label}>Phone (optional)</span>
            <input name="phone" type="tel" autoComplete="tel" className={field} />
            {/* Says what the number is for, before it is given. This line is
                what makes the stored consent timestamp mean anything. */}
            <span className="mt-1.5 block text-[12px] leading-relaxed text-faint">
              Used for an appointment reminder. Reply STOP any time.
            </span>
          </label>

          {!isInstant && (
            <>
              <label className="block">
                <span className={label}>Placement</span>
                <input name="placement" placeholder="left forearm" className={field} />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={label}>Size</span>
                  <input name="sizeInches" placeholder="6 x 4 in" className={field} />
                </label>
                <label className="block">
                  <span className={label}>Budget</span>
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
                <span className={label}>Reference link (optional)</span>
                <input name="referenceUrl" type="url" placeholder="https://…" className={field} />
                <span className="mt-1.5 block text-[12px] text-faint">
                  Photo upload is coming — for now paste a link to your references.
                </span>
              </label>
            </>
          )}

          <label className="block">
            <span className={label}>{isInstant ? "Anything else? (optional)" : "Your idea"}</span>
            <textarea name="message" rows={4} className={field} />
          </label>
        </div>
      </section>

      {depositCents !== null && depositCents > 0 && (
        <p className="mt-6 rounded-[var(--corner)] border border-line px-4 py-3.5 text-[13.5px] leading-relaxed text-muted">
          A <span className="font-medium text-ink">{formatCents(depositCents)}</span> deposit holds
          this {isInstant ? "slot" : "booking once quoted"}. You&rsquo;ll get payment details on the
          next screen — it goes straight to the artist.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-5 text-[13.5px] text-bad">
          {error}
        </p>
      )}

      {/* Fixed rather than inline: on a long inquiry form the submit would
          otherwise sit below three screens of fields. */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 px-5 pt-3">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 backdrop-blur-bar [mask-image:linear-gradient(to_top,#000_55%,transparent)]"
        />
        <div className="relative mx-auto max-w-md">
          <button
            type="submit"
            disabled={pending}
            className={`flex h-12 w-full items-center justify-center text-[15px] font-medium shadow-pop transition-opacity duration-200 ease-out disabled:opacity-40 ${buttonClass(theme)}`}
          >
            {pending ? "Sending…" : isInstant ? "Request this time" : "Send inquiry"}
          </button>
        </div>
      </div>
    </form>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="flex size-5 items-center justify-center rounded-full border border-line text-[11px] text-faint"
      >
        {n}
      </span>
      <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">{title}</h2>
    </div>
  );
}
