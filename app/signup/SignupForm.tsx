"use client";

import { useEffect, useState, useTransition } from "react";
import { suggestHandle } from "@/lib/handle";
import { checkHandle, createShop } from "./actions";

const field =
  "mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint focus:border-muted focus:outline-none";

type Trade = "TATTOO" | "HAIR";

export function SignupForm() {
  const [trade, setTrade] = useState<Trade | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [handleTouched, setHandleTouched] = useState(false);
  const [handleState, setHandleState] = useState<{ available: boolean; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  const effectiveHandle = handleTouched ? handle : suggestHandle(displayName);

  // Debounced availability check. Nothing destructive, so a stale result just
  // gets overwritten by the next one.
  useEffect(() => {
    // Every state update happens inside the timer, never synchronously in the
    // effect body — a sync setState here would cascade an extra render pass.
    const timer = setTimeout(() => {
      if (!effectiveHandle) {
        setHandleState(null);
        return;
      }
      checkHandle(effectiveHandle).then(setHandleState);
    }, 350);
    return () => clearTimeout(timer);
  }, [effectiveHandle]);

  if (done) {
    return (
      <div className="mt-8 rounded-2xl border border-line p-5">
        <h2 className="text-[15px] font-medium">Check your email</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Your page is created. We sent a link to finish setting it up — it works once and expires in
          15 minutes.
        </p>
      </div>
    );
  }

  if (!trade) {
    return (
      <div className="mt-8">
        <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">What do you do?</h2>
        <div className="mt-4 space-y-3">
          {(
            [
              ["TATTOO", "Tattoo artist", "Flash, custom pieces, deposits that hold a date"],
              ["HAIR", "Hair stylist", "Cuts, colour, corrections, rebooking"],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTrade(value)}
              className="w-full rounded-2xl border border-line p-4 text-left transition-colors duration-200 ease-out active:border-muted"
            >
              <span className="block text-[16px] font-medium">{label}</span>
              <span className="mt-1 block text-[13px] text-muted">{hint}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-[12.5px] text-faint">
          This only picks your starting services and hours. You can change everything after.
        </p>
      </div>
    );
  }

  return (
    <form
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const data = new FormData(e.currentTarget);
        startTransition(async () => {
          const result = await createShop({
            email: String(data.get("email") ?? ""),
            displayName,
            handle: effectiveHandle,
            trade,
            // Their real zone, so opening hours mean what they expect.
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
          if (result.ok) setDone(true);
          else setError(result.error);
        });
      }}
    >
      <button
        type="button"
        onClick={() => setTrade(null)}
        className="text-[13px] text-muted underline underline-offset-4"
      >
        ← {trade === "TATTOO" ? "Tattoo artist" : "Hair stylist"}
      </button>

      <div className="mt-5 space-y-4">
        <label className="block">
          <span className="text-[13px] text-muted">Your name or studio</span>
          <input
            name="displayName"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={trade === "TATTOO" ? "Lucy Ink" : "Salon Mar"}
            className={field}
          />
        </label>

        <label className="block">
          <span className="text-[13px] text-muted">Your link</span>
          <div className="mt-1.5 flex items-center rounded-xl border border-line bg-surface px-3.5">
            <span className="text-[16px] text-faint">book.me/@</span>
            <input
              name="handle"
              required
              value={effectiveHandle}
              onChange={(e) => {
                setHandleTouched(true);
                setHandle(e.target.value);
              }}
              className="w-full bg-transparent py-3 text-[16px] focus:outline-none"
            />
          </div>
          {handleState && effectiveHandle && (
            <span
              className={`mt-1.5 block text-[12.5px] ${
                handleState.available ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {handleState.available ? "Available" : handleState.error}
            </span>
          )}
        </label>

        <label className="block">
          <span className="text-[13px] text-muted">Email</span>
          <input name="email" type="email" required autoComplete="email" className={field} />
          <span className="mt-1.5 block text-[12px] text-faint">
            No password — we email you a link to sign in.
          </span>
        </label>
      </div>

      {error && <p className="mt-5 text-[13.5px] text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={pending || handleState?.available === false}
        className="mt-6 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out disabled:opacity-40"
      >
        {pending ? "Creating…" : "Create my page"}
      </button>
    </form>
  );
}
