"use client";

import { useCallback, useEffect, useRef } from "react";
import Image from "next/image";

export type LightboxItem = {
  id: string;
  imageUrl: string;
  fullUrl: string | null;
  caption: string | null;
};

/**
 * Full-screen view of one portfolio photo.
 *
 * Built on <dialog> rather than a positioned div because showModal() gives the
 * top layer, Escape-to-close, background inertness, and focus containment for
 * free — all of which are tedious and easy to get subtly wrong by hand. Same
 * reasoning as the FAQ's <details>.
 *
 * The grid crop is painted underneath the full image, blurred and scaled. It is
 * already in cache from the grid the visitor just tapped, so the tile appears to
 * bloom into place instead of flashing empty while 1600px arrives over hotel
 * wifi. When fullUrl is null — seeded pages, rows predating the column — this
 * layer is all there is, and a soft crop beats a broken tile.
 */
export function Lightbox({
  items,
  index,
  onIndex,
  onClose,
}: {
  items: LightboxItem[];
  /** Which photo is open, or null when closed. */
  index: number | null;
  onIndex: (next: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const open = index !== null;
  const item = index === null ? null : items[index];

  const step = useCallback(
    (delta: number) => {
      if (index === null) return;
      const next = index + delta;
      if (next < 0 || next >= items.length) return;
      onIndex(next);
    },
    [index, items.length, onIndex]
  );

  // Drive the dialog from state rather than calling showModal() at the click
  // site, so the element can never disagree with the prop that describes it.
  //
  // Keyed on `index` and not just `open` so this re-asserts itself on every
  // tap. If the element ever ends up closed while state still says open, the
  // next tile tapped would otherwise only change which photo was selected —
  // silently, behind a viewer that never reappears. Both calls are guarded, so
  // running this more often is free.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open, index]);

  // The `close` event does not bubble, so React's onClose prop never fires and
  // state silently desyncs from the element — Escape would leave the viewer
  // "open" as far as this component knew, and the scroll lock below would never
  // be released, freezing the page behind it. Listen natively instead. This
  // also covers Escape, which fires `cancel` and then `close`.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener("close", onClose);
    return () => el.removeEventListener("close", onClose);
  }, [onClose]);

  // showModal() blocks interaction with the page behind but not scrolling of
  // it, and a background that scrolls under a full-screen photo reads as a bug.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
      // Escape is handled here as well as by the `close` listener above,
      // because the two are not equivalent: the browser closes the element on
      // Escape whether or not anything hears about it, and a `close` event that
      // fails to arrive leaves this component believing the viewer is still
      // open — the reopen tap then does nothing and the page stays locked. This
      // path depends on no event beyond the keystroke itself. Closing twice is
      // harmless; closing zero times is not.
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, step, onClose]);

  if (items.length === 0) return null;

  return (
    <dialog
      ref={ref}
      onClick={(event) => {
        // A click landing on the dialog itself is a click on the letterboxing
        // around the photo — the desktop equivalent of tapping away.
        if (event.target === event.currentTarget) onClose();
      }}
      onTouchStart={(event) => {
        const touch = event.changedTouches[0];
        touchStart.current = { x: touch.clientX, y: touch.clientY };
      }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        if (!start) return;
        touchStart.current = null;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        // Horizontal intent only: a mostly-vertical drag is someone trying to
        // dismiss or scroll, not to change photo.
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
        step(dx < 0 ? 1 : -1);
      }}
      className="max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/90 backdrop:backdrop-blur-sm"
      style={{ width: "100vw", height: "100dvh" }}
      aria-label="Photo viewer"
    >
      {index !== null && item && (
        <div className="relative flex h-full w-full flex-col">
          <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <span className="text-[13px] tabular-nums text-white/60">
              {index + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-2 flex size-11 items-center justify-center text-[22px] leading-none text-white/80"
            >
              ✕
            </button>
          </div>

          <div className="relative min-h-0 flex-1">
            {/* Blurred grid crop: instant, already cached, never the subject.
                Eager because next/image defaults to lazy, and a lazily-loaded
                placeholder is a contradiction — it would arrive after the thing
                it exists to stand in for. Costs nothing: these exact bytes are
                in cache from the tile the visitor just tapped. */}
            <Image
              key={`${item.id}-placeholder`}
              src={item.imageUrl}
              alt=""
              aria-hidden
              fill
              sizes="100vw"
              loading="eager"
              className="scale-110 object-contain blur-xl"
              unoptimized
            />
            <Image
              key={item.id}
              src={item.fullUrl ?? item.imageUrl}
              alt={item.caption ?? "Portfolio photo"}
              fill
              sizes="100vw"
              className="object-contain"
              priority
            />
          </div>

          <div className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            {item.caption && (
              <p className="mx-auto max-w-md text-center text-[13.5px] leading-relaxed text-white/70">
                {item.caption}
              </p>
            )}
          </div>

          {/* Pointer-only affordances. Touch gets the swipe, and arrows sitting
              over a phone-width photo would cover the work itself. */}
          {index > 0 && (
            <Arrow direction="prev" onClick={() => step(-1)} />
          )}
          {index < items.length - 1 && (
            <Arrow direction="next" onClick={() => step(1)} />
          )}
        </div>
      )}
    </dialog>
  );
}

function Arrow({ direction, onClick }: { direction: "prev" | "next"; onClick: () => void }) {
  const prev = direction === "prev";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={prev ? "Previous photo" : "Next photo"}
      className={`absolute top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-[18px] text-white/80 backdrop-blur-sm transition-colors duration-200 hover:bg-white/20 [@media(pointer:fine)]:flex ${
        prev ? "left-3" : "right-3"
      }`}
    >
      {prev ? "‹" : "›"}
    </button>
  );
}
