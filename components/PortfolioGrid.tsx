"use client";

import { useState } from "react";
import Image from "next/image";

type Item = { id: string; imageUrl: string; caption: string | null };

const INITIAL = 9;

/**
 * The work, in a grid.
 *
 * Capped at nine because an unbounded grid buries the services — fourteen
 * photos on a phone is roughly 1600px of scroll before a client sees anything
 * bookable. The rest is one tap away.
 *
 * The first photo is used as the page hero above, so it is skipped here; the
 * grid would otherwise open with the image the visitor just scrolled past.
 */
export function PortfolioGrid({ items }: { items: Item[] }) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const hidden = items.length - INITIAL;
  const visible = expanded ? items : items.slice(0, INITIAL);
  const showOverlay = !expanded && hidden > 0;

  return (
    <section aria-label="Portfolio" className="mt-10">
      <h2 className="px-5 text-micro uppercase tracking-eyebrow text-faint">Recent work</h2>

      <div className="mt-4 grid grid-cols-3 gap-[3px]">
        {visible.map((item, i) => {
          const isLast = showOverlay && i === visible.length - 1;
          return (
            <div key={item.id} className="relative aspect-square overflow-hidden bg-surface">
              <Image
                src={item.imageUrl}
                alt={item.caption ?? ""}
                fill
                sizes="(max-width: 448px) 33vw, 149px"
                className="object-cover transition-transform duration-500 ease-out hover:scale-[1.04]"
                priority={i < 3}
                unoptimized
              />
              {isLast && (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="absolute inset-0 flex items-center justify-center bg-canvas/60 text-[17px] font-medium backdrop-blur-[2px] transition-colors duration-300 ease-out active:bg-canvas/75"
                >
                  +{hidden}
                  <span className="sr-only"> more photos</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
