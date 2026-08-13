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
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      <div className="mx-auto max-w-md">
        <a
          href="#services"
          tabIndex={visible ? 0 : -1}
          className="flex h-12 items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink shadow-lg shadow-black/40 transition-opacity duration-200 ease-out active:opacity-85"
        >
          {label}
        </a>
      </div>
    </div>
  );
}
