"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import { BRAND, handleLabel } from "@/lib/brand";
import { suggestHandle } from "@/lib/handle";
import { TRADES, TRADE_ORDER } from "@/lib/trades";
import { PhonePreview } from "@/components/marketing/PhonePreview";
import { checkHandle, createShop } from "./actions";

const field =
  "mt-1.5 w-full rounded-field border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint transition-colors duration-200 focus:border-accent focus:outline-none";

type Trade = (typeof TRADE_ORDER)[number];

/** The photo each trade's picker card and live preview use. */
const TRADE_ART: Record<Trade, { cover: string; grid: string[] }> = {
  TATTOO: {
    cover: "/stock/tattoo/1.jpg",
    grid: ["/stock/tattoo/3.jpg", "/stock/tattoo/4.jpg", "/stock/tattoo/5.jpg"],
  },
  HAIR: {
    cover: "/stock/hair/1.jpg",
    grid: ["/stock/hair/2.jpg", "/stock/hair/3.jpg", "/stock/hair/4.jpg"],
  },
  NAILS: {
    cover: "/stock/nails/1.jpg",
    grid: ["/stock/nails/2.jpg", "/stock/nails/3.jpg", "/stock/nails/4.jpg"],
  },
};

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
      <div className="rise mt-10 rounded-card border border-line bg-surface/50 p-6 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-accent/15 text-[22px]">
          ✉
        </div>
        <h2 className="mt-4 font-display text-[24px] leading-tight">Check your email</h2>
        <p className="mx-auto mt-2 max-w-[34ch] text-[14px] leading-relaxed text-muted">
          Your page is created. We sent a link to finish setting it up — it works once and expires
          in 15 minutes.
        </p>
      </div>
    );
  }

  // ---- Step 1: what do you do -------------------------------------------
  if (!trade) {
    return (
      <div className="mt-8">
        <Progress step={1} />
        <h2 className="mt-5 font-display text-[26px] leading-tight">What do you do?</h2>

        <div className="mt-5 flex flex-col gap-3">
          {TRADE_ORDER.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTrade(value)}
              className="group flex items-center gap-4 rounded-card border border-line p-3 text-left transition-all duration-200 ease-out hover:border-line-strong hover:bg-surface/40 active:scale-[0.99]"
            >
              {/* A square thumbnail rather than a letterboxed background: a
                  1000px-square photo cropped to a 100px-tall strip and then
                  covered by a scrim shows nothing worth showing. */}
              <span className="relative size-[76px] shrink-0 overflow-hidden rounded-[0.7rem]">
                <Image
                  src={TRADE_ART[value].cover}
                  alt=""
                  fill
                  sizes="76px"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-110"
                />
              </span>
              <span className="min-w-0">
                <span className="block text-[17px] font-medium">{TRADES[value].label}</span>
                <span className="mt-1 block text-[13px] leading-snug text-muted">
                  {TRADES[value].hint}
                </span>
              </span>
              <span aria-hidden className="ml-auto pr-1 text-muted transition-transform duration-200 group-hover:translate-x-0.5">
                →
              </span>
            </button>
          ))}
        </div>

        <p className="mt-5 text-[12.5px] leading-relaxed text-faint">
          This only picks your starting services and hours. You can change everything after.
        </p>
      </div>
    );
  }

  // ---- Step 2: name it ---------------------------------------------------
  const art = TRADE_ART[trade];

  return (
    <div className="mt-8">
      <Progress step={2} />

      <button
        type="button"
        onClick={() => setTrade(null)}
        className="mt-5 text-[13px] text-muted underline underline-offset-4 transition-colors duration-200 hover:text-ink"
      >
        ← {TRADES[trade].label}
      </button>

      {/* The page appearing as they type is the point: setup stops being a form
          and becomes a thing taking shape. */}
      <div className="mt-6 flex justify-center">
        <PhonePreview
          photo={art.cover}
          name={displayName.trim() || TRADES[trade].namePlaceholder}
          tagline={effectiveHandle ? handleLabel(effectiveHandle) : TRADES[trade].label}
          grid={art.grid}
          className="scale-[0.82] origin-top"
        />
      </div>

      <form
        className="-mt-8"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const data = new FormData(e.currentTarget);
          startTransition(async () => {
            const result = await createShop({
              email: String(data.get("email") ?? ""),
              password: String(data.get("password") ?? ""),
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
        <div className="space-y-4">
          <label className="block">
            <span className="text-[13px] text-muted">Your name or studio</span>
            <input
              name="displayName"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={TRADES[trade].namePlaceholder}
              className={field}
            />
          </label>

          <label className="block">
            <span className="text-[13px] text-muted">Your link</span>
            <div className="mt-1.5 flex items-center rounded-field border border-line bg-surface px-3.5 focus-within:border-accent">
              <span className="text-[16px] text-faint">{BRAND.handlePrefix}</span>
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
                className={`mt-1.5 flex items-center gap-1.5 text-[12.5px] ${
                  handleState.available ? "text-good" : "text-bad"
                }`}
              >
                {handleState.available ? "✓ Available" : handleState.error}
              </span>
            )}
          </label>

          <label className="block">
            <span className="text-[13px] text-muted">Email</span>
            <input name="email" type="email" required autoComplete="email" className={field} />
          </label>

          <label className="block">
            <span className="text-[13px] text-muted">
              Password <span className="text-faint">(optional)</span>
            </span>
            <input
              name="password"
              type="password"
              minLength={10}
              autoComplete="new-password"
              className={field}
            />
            <span className="mt-1.5 block text-[12px] text-faint">
              Leave it empty and we&rsquo;ll email you a link each time. At least 10 characters if
              you set one.
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="mt-5 text-[13.5px] text-bad">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending || handleState?.available === false}
          className="mt-7 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink shadow-lift transition-all duration-200 ease-out hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-40"
        >
          {pending ? "Creating…" : "Create my page"}
        </button>
      </form>
    </div>
  );
}

function Progress({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-2">
      {[1, 2].map((n) => (
        <span
          key={n}
          className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
            n <= step ? "bg-accent" : "bg-line"
          }`}
        />
      ))}
      <span className="ml-1 text-[11px] tabular text-faint">{step}/2</span>
    </div>
  );
}
