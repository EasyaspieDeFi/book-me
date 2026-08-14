"use client";

import type { Trade } from "@prisma/client";
import { PoweredBadge } from "@/components/brand/PoweredBadge";
import { PageHeader } from "./PageHeader";
import { SectionView, type SectionData } from "./sections";
import { StickyBookBar } from "@/components/StickyBookBar";
import type { PageContent } from "@/lib/page/content";
import { backgroundStyle, buttonClass, themeStyle } from "@/lib/page/theme";

/**
 * The public page, composed from stored content.
 *
 * This exists so the editor's preview is not a mock-up: it renders this exact
 * component against draft state, which means "preview" and "live" cannot drift
 * — an artist tapping a colour sees the real page change, not an approximation
 * of it. Everything specific to a header layout or a block type lives in
 * PageHeader and SectionView; this file is only the frame around them.
 */

export type PublicPageData = {
  page: {
    slug: string;
    displayName: string;
    bio: string | null;
    avatarUrl: string | null;
    instagramHandle: string | null;
    trade: Trade;
  };
  content: PageContent;
  services: SectionData["services"];
  portfolio: SectionData["portfolio"];
};

export function PublicPageView({
  data,
  /** False in the editor preview, which has no viewport of its own: a fixed
   *  background or sticky bar there would escape the phone frame and sit over
   *  the controls. */
  chrome = true,
  showBadge = true,
  /**
   * Where this page is being served from, without a trailing slash.
   *
   * Defaults to "/@slug". Passed as "" when the page is answering on the
   * artist's own domain, so the booking links read lucyink.com/book/… rather
   * than dragging our handle onto a URL they paid to own.
   */
  basePath,
}: {
  data: PublicPageData;
  chrome?: boolean;
  showBadge?: boolean;
  basePath?: string;
}) {
  const { content, page, services } = data;
  const { theme, header, sections } = content;

  const hasInstant = services.some((s) => s.bookingMode === "INSTANT");
  const cta = header.ctaLabel || (hasInstant ? "Book now" : "Request a booking");

  const sectionData: SectionData = {
    theme,
    basePath: basePath ?? `/@${page.slug}`,
    services,
    portfolio: data.portfolio,
  };

  return (
    // The theme is eight CSS variables on this wrapper. Every `bg-canvas` and
    // `text-muted` below repaints from them, so no component knows it is themed.
    <div
      style={themeStyle(theme)}
      className={`font-page-body ${chrome ? "min-h-dvh" : "relative isolate h-full overflow-hidden"}`}
    >
      <div
        aria-hidden
        className={`${chrome ? "fixed" : "absolute"} inset-0 -z-10`}
        style={backgroundStyle(theme)}
      />

      <main className={`mx-auto max-w-md ${chrome ? "min-h-dvh pb-28" : "pb-16"}`}>
        <PageHeader
          header={header}
          theme={theme}
          displayName={page.displayName}
          bio={page.bio}
          instagramHandle={page.instagramHandle}
          avatarUrl={page.avatarUrl}
          trade={page.trade}
          fallbackCoverUrl={data.portfolio[0]?.imageUrl ?? null}
          ctaLabel={cta}
        />

        {sections.map((section) => (
          <SectionView key={section.id} section={section} data={sectionData} />
        ))}

        {showBadge && <PoweredBadge slug={page.slug} />}
      </main>

      {/* The floating CTA is the same button as the one in the header, so it
          takes the same shape and fill — a pill hovering under a square page
          reads as something the artist did not choose. */}
      {chrome && services.length > 0 && (
        <StickyBookBar label={cta} actionClass={buttonClass(theme)} />
      )}
    </div>
  );
}
