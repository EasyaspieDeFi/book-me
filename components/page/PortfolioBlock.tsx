"use client";

import { useState } from "react";
import Image from "next/image";
import { Lightbox } from "./Lightbox";

type Item = { id: string; imageUrl: string; fullUrl: string | null; caption: string | null };

const INITIAL = 9;

/**
 * The portfolio, in whichever shape the artist chose.
 *
 * Portfolio comes before the service menu on purpose — both trades sell on
 * visuals, and the page is almost always opened from an Instagram bio. But an
 * unbounded grid buries the services: fourteen photos on a phone is roughly
 * 1600px of scroll before a client sees anything bookable. So the grid caps at
 * nine and the rest is one tap away.
 *
 * `stack` and `carousel` exist because a 3-up grid flatters a tattoo flash
 * sheet and does nothing for a balayage before/after. Same cap, same images,
 * different reading order.
 *
 * Every tile opens full-screen. The grid crop is a 1:1 square whatever the
 * photo's real shape, which is fine as an index and wrong as a viewer — a
 * full-length sleeve read through a centre crop is mostly forearm. The
 * lightbox is where the actual work gets seen.
 */
export function PortfolioBlock({
  items,
  layout = "grid",
  rounded = false,
}: {
  items: Item[];
  layout?: "grid" | "stack" | "carousel";
  rounded?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [openAt, setOpenAt] = useState<number | null>(null);

  if (items.length === 0) return null;

  const hidden = items.length - INITIAL;
  const visible = expanded ? items : items.slice(0, INITIAL);
  const showMore = !expanded && hidden > 0;
  const corner = rounded ? "rounded-[var(--corner)]" : "";

  // The viewer always spans the whole portfolio, not just the visible slice:
  // paging past the ninth photo inside the lightbox shouldn't stop at the same
  // cap the grid uses to keep the services above the fold.
  const viewer = (
    <Lightbox items={items} index={openAt} onIndex={setOpenAt} onClose={() => setOpenAt(null)} />
  );

  if (layout === "carousel") {
    return (
      <section aria-label="Portfolio" className="mt-8">
        {/* Edge-to-edge scroller: the peeking next image is what tells a
            thumb there is more, without a control to explain. */}
        <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOpenAt(i)}
              aria-label={item.caption ?? `View photo ${i + 1}`}
              className={`relative aspect-[4/5] w-[78%] shrink-0 snap-center overflow-hidden bg-surface ${corner}`}
            >
              <Image
                src={item.imageUrl}
                alt={item.caption ?? ""}
                fill
                sizes="(max-width: 448px) 78vw, 350px"
                className="object-cover"
                priority={i === 0}
              />
            </button>
          ))}
        </div>
        {viewer}
      </section>
    );
  }

  if (layout === "stack") {
    return (
      <section aria-label="Portfolio" className="mt-8 space-y-2 px-5">
        {visible.map((item, i) => (
          <figure key={item.id} className={`relative overflow-hidden bg-surface ${corner}`}>
            <button
              type="button"
              onClick={() => setOpenAt(i)}
              aria-label={item.caption ?? `View photo ${i + 1}`}
              className="block w-full"
            >
              <Image
                src={item.imageUrl}
                alt={item.caption ?? ""}
                width={800}
                height={800}
                sizes="(max-width: 448px) 100vw, 448px"
                className="h-auto w-full object-cover"
                priority={i === 0}
              />
            </button>
            {item.caption && (
              <figcaption className="px-1 pt-1.5 text-[12.5px] text-faint">{item.caption}</figcaption>
            )}
          </figure>
        ))}
        {showMore && <MoreButton hidden={hidden} onClick={() => setExpanded(true)} />}
        {viewer}
      </section>
    );
  }

  return (
    <section aria-label="Portfolio" className="mt-8">
      <div className={`grid grid-cols-3 ${rounded ? "gap-1.5 px-5" : "gap-[3px]"}`}>
        {visible.map((item, i) => {
          const isLast = showMore && i === visible.length - 1;
          return (
            <div
              key={item.id}
              className={`relative aspect-square overflow-hidden bg-surface ${corner}`}
            >
              {/* Sibling of the "+N" button rather than its parent: nesting one
                  button inside another is invalid, and the overlay has to sit
                  on top to keep owning that tile's tap. */}
              <button
                type="button"
                onClick={() => setOpenAt(i)}
                aria-label={item.caption ?? `View photo ${i + 1}`}
                className="absolute inset-0"
              >
                <Image
                  src={item.imageUrl}
                  alt={item.caption ?? ""}
                  fill
                  // Three columns inside a max-w-md column, so images never need
                  // to be wider than roughly a third of a phone screen.
                  sizes="(max-width: 448px) 33vw, 149px"
                  className="object-cover"
                  // The first row is the largest contentful paint on this page.
                  priority={i < 3}
                />
              </button>
              {isLast && (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="absolute inset-0 flex items-center justify-center bg-canvas/55 text-lg font-medium backdrop-blur-[2px] transition-colors duration-300 ease-out active:bg-canvas/75"
                >
                  +{hidden}
                  <span className="sr-only"> more photos</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
      {viewer}
    </section>
  );
}

function MoreButton({ hidden, onClick }: { hidden: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-11 w-full rounded-[var(--corner)] border border-line text-[14px] font-medium"
    >
      Show {hidden} more
    </button>
  );
}
