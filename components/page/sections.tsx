"use client";

import { PortfolioBlock } from "./PortfolioBlock";
import { ServiceList, type Service } from "@/components/ServiceList";
import { resolveLinkUrl, type Section } from "@/lib/page/content";
import { buttonClass, type Theme } from "@/lib/page/theme";

/**
 * One renderer per block type.
 *
 * These are shared by the live page and by the editor's preview — the preview
 * is not a mock-up of the page, it *is* the page, so there is no second
 * implementation to drift. That is also why they are client components: the
 * editor re-renders them from local state on every keystroke.
 */

export type SectionData = {
  theme: Theme;
  /** "/@lucyink", or "" when served on the artist's own domain. */
  basePath: string;
  services: Service[];
  portfolio: { id: string; imageUrl: string; fullUrl: string | null; caption: string | null }[];
};

export function SectionView({ section, data }: { section: Section; data: SectionData }) {
  if (!section.enabled) return null;

  switch (section.type) {
    case "portfolio":
      return (
        <Block title={section.title} align={data.theme.align} flush>
          <PortfolioBlock
            items={data.portfolio}
            layout={data.theme.portfolioLayout}
            rounded={data.theme.corners !== "sharp"}
          />
        </Block>
      );

    case "services":
      return (
        <div className="px-5">
          <ServiceList
            services={data.services}
            basePath={data.basePath}
            title={section.title ?? "Services"}
            actionClass={buttonClass(data.theme)}
          />
        </div>
      );

    case "text":
      if (!section.body.trim()) return null;
      return (
        <Block title={section.title} align={data.theme.align}>
          <div className="space-y-3 text-[15px] leading-relaxed text-muted">
            {section.body.split(/\n{2,}/).map((paragraph, i) => (
              <p key={i} className="whitespace-pre-line">
                {paragraph}
              </p>
            ))}
          </div>
        </Block>
      );

    case "links": {
      const links = section.items
        .map((item) => ({ ...item, href: resolveLinkUrl(item.url) }))
        .filter((item): item is typeof item & { href: string } => Boolean(item.href));
      if (links.length === 0) return null;

      return (
        <Block title={section.title} align={data.theme.align}>
          <ul className="space-y-2.5">
            {links.map((link, i) => (
              <li key={i}>
                <a
                  href={link.href}
                  target={link.href.startsWith("http") ? "_blank" : undefined}
                  // noreferrer as well as noopener: these are artist-entered
                  // destinations, and the referrer would leak which page sent
                  // the visitor to a site they chose, not one we did.
                  rel="noopener noreferrer"
                  className={`flex h-13 min-h-[52px] items-center gap-3 border border-line px-4 text-[15px] font-medium transition-colors duration-200 ease-out active:bg-surface ${
                    data.theme.buttons === "pill" ? "rounded-full" : "rounded-[var(--corner)]"
                  }`}
                >
                  {link.emoji && <span aria-hidden>{link.emoji}</span>}
                  <span className="min-w-0 flex-1 truncate">{link.label}</span>
                  <span aria-hidden className="text-faint">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Block>
      );
    }

    case "faq": {
      const items = section.items.filter((item) => item.q.trim());
      if (items.length === 0) return null;

      return (
        <Block title={section.title} align={data.theme.align}>
          <ul className="border-t border-line">
            {items.map((item, i) => (
              <li key={i} className="border-b border-line">
                {/* <details> rather than state: an FAQ that needs JavaScript to
                    open is an FAQ that is closed on a bad connection. */}
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 text-[15px] font-medium marker:hidden [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <span
                      aria-hidden
                      className="shrink-0 text-faint transition-transform duration-200 group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  {item.a.trim() && (
                    <p className="whitespace-pre-line pb-4 text-[14px] leading-relaxed text-muted">
                      {item.a}
                    </p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </Block>
      );
    }

    case "quote":
      if (!section.text.trim()) return null;
      return (
        <Block align={data.theme.align}>
          <figure className="rounded-[var(--corner)] bg-surface px-5 py-6">
            <blockquote className="font-page-display text-[22px] leading-snug">
              &ldquo;{section.text}&rdquo;
            </blockquote>
            {section.attribution && (
              <figcaption className="mt-3 text-[12.5px] uppercase tracking-eyebrow text-faint">
                {section.attribution}
              </figcaption>
            )}
          </figure>
        </Block>
      );

    case "announcement":
      if (!section.text.trim()) return null;
      return (
        <div className="mt-8 px-5">
          <p
            className={`flex items-center gap-2.5 rounded-[var(--corner)] px-4 py-3 text-[14px] leading-snug ${
              data.theme.align === "center" ? "justify-center text-center" : ""
            }`}
            // A tint of the accent rather than the accent itself: this block
            // sits above the fold on most pages and a full-strength fill there
            // competes with the actual booking button.
            style={{ background: "rgb(var(--accent) / 0.14)", color: "rgb(var(--ink))" }}
          >
            {section.emoji && <span aria-hidden>{section.emoji}</span>}
            <span>{section.text}</span>
          </p>
        </div>
      );

    case "divider":
      return (
        <div className="mt-8 px-5 text-center text-faint" aria-hidden>
          {section.style === "line" && <hr className="border-line" />}
          {section.style === "dots" && <span className="text-[13px] tracking-[0.6em]">•••</span>}
          {section.style === "sparkle" && <span className="text-[13px] tracking-[0.4em]">✦ ✦ ✦</span>}
        </div>
      );
  }
}

function Block({
  title,
  align,
  flush,
  children,
}: {
  title?: string | null;
  align: "left" | "center";
  /** The portfolio manages its own horizontal padding per layout. */
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`mt-10 ${flush ? "" : "px-5"} ${align === "center" ? "text-center" : ""}`}>
      {title && (
        <h2
          className={`font-page-display text-[11px] uppercase tracking-eyebrow text-faint ${flush ? "px-5" : ""}`}
        >
          {title}
        </h2>
      )}
      <div className={title ? "mt-3" : ""}>{children}</div>
    </section>
  );
}
