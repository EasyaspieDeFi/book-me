import Image from "next/image";

/**
 * A miniature of a real bio page, in a phone frame.
 *
 * Built from the same shapes the live page uses rather than a flat screenshot:
 * it stays honest when the product changes, it is a fraction of the weight of
 * an image, and it scales crisply on any display. The one thing a landing page
 * for this product must do is show the thing itself.
 */
export function PhonePreview({
  photo,
  name,
  tagline,
  grid,
  className = "",
}: {
  photo: string;
  name: string;
  tagline: string;
  grid: string[];
  className?: string;
}) {
  return (
    <div className={`relative mx-auto w-[248px] ${className}`}>
      <div className="rounded-[2.25rem] border border-line-strong bg-canvas p-2 shadow-pop">
        <div className="relative overflow-hidden rounded-[1.8rem] bg-canvas">
          {/* Cover */}
          <div className="relative aspect-[4/5]">
            <Image
              src={photo}
              alt=""
              fill
              sizes="248px"
              className="object-cover"
            />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/10 to-transparent" />

            <div className="absolute inset-x-0 bottom-0 p-3.5">
              <div className="flex items-end gap-2">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface font-display text-[15px] ring-2 ring-canvas">
                  {name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <p className="text-[7px] uppercase tracking-eyebrow text-faint">{tagline}</p>
                  <p className="truncate font-display text-[17px] leading-tight">{name}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="px-3.5 pb-4">
            <div className="mt-3 flex h-7 items-center justify-center rounded-full bg-accent text-[10px] font-medium text-accent-ink">
              Book now
            </div>

            <div className="mt-3 grid grid-cols-3 gap-[2px]">
              {grid.map((src) => (
                <div key={src} className="relative aspect-square overflow-hidden">
                  <Image src={src} alt="" fill sizes="80px" className="object-cover" />
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1.5">
              {[
                ["Flash — small", "$150"],
                ["Custom piece", "Quote"],
              ].map(([label, price]) => (
                <div
                  key={label}
                  className="flex items-center justify-between rounded-lg border border-line px-2 py-1.5"
                >
                  <span className="text-[8.5px]">{label}</span>
                  <span className="tabular text-[8.5px] text-muted">{price}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
