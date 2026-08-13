import Image from "next/image";
import type { Header } from "@/lib/page/content";
import { AVATAR_CLASS, buttonClass, type Theme } from "@/lib/page/theme";
import { tradeLabel } from "@/lib/trades";
import type { Trade } from "@prisma/client";

type Props = {
  header: Header;
  theme: Theme;
  displayName: string;
  bio: string | null;
  instagramHandle: string | null;
  avatarUrl: string | null;
  trade: Trade;
  /** Their strongest photo, used when the header layout wants a cover. */
  fallbackCoverUrl: string | null;
  ctaLabel: string;
};

/**
 * The top of an artist's page, in one of four layouts.
 *
 * `cover` leads with a full-bleed photo because these are visual trades and a
 * client arriving from an Instagram bio decides in about two seconds. The other
 * three exist because that only suits some pages: a nail tech with five close-up
 * shots wants the grid to do the talking, and a page with no photos at all still
 * has to look deliberate rather than broken — which is what every brand-new
 * signup sees first.
 */
export function PageHeader({
  header,
  theme,
  displayName,
  bio,
  instagramHandle,
  avatarUrl,
  trade,
  fallbackCoverUrl,
  ctaLabel,
}: Props) {
  const cover = header.coverUrl ?? fallbackCoverUrl;
  const monogram = displayName.trim().charAt(0).toUpperCase();
  const tagline = header.tagline ?? tradeLabel(trade);
  const centered = theme.align === "center" || header.layout === "centered";

  const avatar = avatarUrl ? (
    <Image
      src={avatarUrl}
      alt=""
      width={64}
      height={64}
      unoptimized
      className={`size-16 shrink-0 object-cover ring-2 ring-canvas ${AVATAR_CLASS[theme.avatar]}`}
    />
  ) : (
    <div
      aria-hidden
      className={`flex size-16 shrink-0 items-center justify-center bg-surface font-page-display text-[27px] leading-none ring-2 ring-canvas ${AVATAR_CLASS[theme.avatar]}`}
    >
      {monogram}
    </div>
  );

  const name = (
    <div className={`min-w-0 ${centered ? "" : "pb-0.5"}`}>
      {tagline && (
        <p className="text-[11px] uppercase tracking-eyebrow text-faint">{tagline}</p>
      )}
      <h1 className="mt-1 font-page-display text-[34px] leading-[1.02] tracking-tight">
        {displayName}
      </h1>
    </div>
  );

  const handleLink = header.showInstagram && instagramHandle && (
    <a
      href={`https://instagram.com/${instagramHandle}`}
      rel="noopener noreferrer"
      target="_blank"
      className="mt-2 inline-block text-[13px] text-faint transition-colors duration-200 ease-out active:text-muted"
    >
      @{instagramHandle}
    </a>
  );

  const identity =
    header.layout === "cover" && cover ? (
      <div className="relative aspect-[4/5] w-full overflow-hidden">
        <Image
          src={cover}
          alt=""
          fill
          priority
          sizes="(max-width: 448px) 100vw, 448px"
          className="object-cover"
          unoptimized
        />
        {/* Two stops: a short lift at the top so the status-bar area stays
            readable, and a long ramp at the foot so the name sits on solid
            ground whatever the photo does. */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-b from-canvas/50 via-transparent to-canvas"
        />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-canvas" />
        <div className={`absolute inset-x-0 bottom-0 px-5 pb-6 ${centered ? "text-center" : ""}`}>
          <div className={`flex items-end gap-3.5 ${centered ? "flex-col items-center gap-3" : ""}`}>
            {avatar}
            {name}
          </div>
          {handleLink}
        </div>
      </div>
    ) : header.layout === "card" ? (
      <div className="px-5 pt-10">
        <div className="rounded-[var(--corner)] border border-line bg-surface p-5">
          <div className={`flex items-end gap-3.5 ${centered ? "flex-col items-center gap-3 text-center" : ""}`}>
            {avatar}
            {name}
          </div>
          {handleLink}
        </div>
      </div>
    ) : (
      <div className={`px-5 pt-12 ${centered ? "text-center" : ""}`}>
        <div className={`flex items-end gap-3.5 ${centered ? "flex-col items-center gap-3" : ""}`}>
          {avatar}
          {name}
        </div>
        {handleLink}
      </div>
    );

  return (
    <header className="rise">
      {identity}

      {bio && (
        <p
          className={`mt-5 px-5 text-[15px] leading-relaxed text-muted ${centered ? "text-center" : ""}`}
        >
          {bio}
        </p>
      )}

      <div className={`mt-6 flex items-center gap-2.5 px-5 ${centered ? "justify-center" : ""}`}>
        <a
          href="#services"
          className={`flex h-12 flex-1 items-center justify-center text-[15px] font-medium shadow-lift transition-opacity duration-200 ease-out active:opacity-85 ${buttonClass(theme)}`}
        >
          {ctaLabel}
        </a>
      </div>
    </header>
  );
}
