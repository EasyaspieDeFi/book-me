"use client";

import { useState } from "react";
import Image from "next/image";

type Item = { id: string; imageUrl: string; caption: string | null };

const INITIAL = 9;

/**
 * Portfolio comes before the service menu on purpose — both trades sell on
 * visuals, and the page is almost always opened from an Instagram bio.
 *
 * But an unbounded grid buries the services: fourteen photos on a phone is
 * roughly 1600px of scroll before a client sees anything bookable. So the grid
 * caps at nine and the rest is one tap away.
 */
export function PortfolioGrid({ items }: { items: Item[] }) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) return null;

  const hidden = items.length - INITIAL;
  const visible = expanded ? items : items.slice(0, INITIAL);
  const showOverlay = !expanded && hidden > 0;

  return (
    <section aria-label="Portfolio" className="mt-8">
      <div className="grid grid-cols-3 gap-[3px]">
        {visible.map((item, i) => {
          const isLast = showOverlay && i === visible.length - 1;
          return (
            <div key={item.id} className="relative aspect-square overflow-hidden bg-surface">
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
    </section>
  );
}
