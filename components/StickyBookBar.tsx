"use client";

import { useEffect, useState } from "react";

/**
 * A fixed CTA so booking is reachable from anywhere on the page, not just the
 * top — the portfolio is long by design and an anchor button at the header is
 * only useful before you scroll.
 *
 * It hides once the services section is on screen. That is not only polish: a
 * fixed bar would otherwise sit on top of the Book buttons it is pointing at.
 */
export function StickyBookBar({ label = "Book now" }: { label?: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const services = document.getElementById("services");
    if (!services) return;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      // No rootMargin: the moment any part of the services list is on screen
      // the bar must be gone, or it sits on top of the first Book button.
      { threshold: 0 }
    );

    observer.observe(services);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      aria-hidden={!visible}
      className={`pb-safe fixed inset-x-0 bottom-0 z-20 px-5 pt-3 transition-all duration-300 ease-out ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      {/* Blurs the page under it rather than sitting on an opaque slab, so the
          photography still reads through at the bottom edge. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 backdrop-blur-bar [mask-image:linear-gradient(to_top,#000_55%,transparent)]"
      />
      <div className="relative mx-auto max-w-md">
        <a
          href="#services"
          tabIndex={visible ? 0 : -1}
          className="flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-medium text-canvas shadow-pop transition-opacity duration-200 ease-out active:opacity-85"
        >
          {label}
        </a>
      </div>
    </div>
  );
}
