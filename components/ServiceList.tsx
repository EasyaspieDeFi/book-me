import Link from "next/link";
import { formatCents, formatDuration, formatServicePrice, resolveDepositCents } from "@/lib/money";

export type Service = {
  id: string;
  name: string;
  description: string | null;
  bookingMode: "INSTANT" | "INQUIRY";
  priceMode: "FIXED" | "FROM" | "QUOTE";
  priceCents: number | null;
  durationMinutes: number;
  depositCents: number | null;
  depositPercent: number | null;
};

/**
 * The two booking modes are visually distinct because they promise different
 * things: INSTANT holds a real slot now, INQUIRY starts a conversation that
 * ends in a quote. Blurring them is how clients end up surprised.
 *
 * Each service is a card rather than a table row — on a phone, a row with a
 * price at one edge and a button at the other forces the eye across dead space,
 * and the tap target ends up smaller than the thing it sits in.
 */
function ServiceCard({
  service,
  basePath,
  actionClass,
}: {
  service: Service;
  /**
   * Where this page lives, without a trailing slash: "/@lucyink" normally, and
   * "" when the page is being served on the artist's own domain — where the
   * handle is not part of the address any more.
   */
  basePath: string;
  /** The page theme's button shape and fill; omitted on product surfaces. */
  actionClass?: string;
}) {
  const price = formatServicePrice(service);
  const deposit = resolveDepositCents(service);
  const isInstant = service.bookingMode === "INSTANT";

  return (
    <li>
      <Link
        href={`${basePath}/book/${service.id}`}
        className="group block rounded-card border border-line bg-surface/60 p-4 transition-all duration-200 ease-out hover:border-line-strong hover:bg-surface active:scale-[0.99]"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-heading font-medium">{service.name}</h3>
            {service.description && (
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                {service.description}
              </p>
            )}
          </div>
          <span className="tabular shrink-0 text-[15px] font-medium">
            {price ?? <span className="text-muted">Quote</span>}
          </span>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-3">
          <p className="tabular min-w-0 truncate text-[12.5px] text-faint">
            {[
              isInstant ? formatDuration(service.durationMinutes) : "Time set after quote",
              deposit !== null && deposit > 0 ? `${formatCents(deposit)} deposit` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <span
            className={
              isInstant
                ? `shrink-0 px-4 py-1.5 text-[13px] font-medium transition-opacity duration-200 ease-out group-hover:opacity-90 ${
                    actionClass ?? "rounded-full bg-ink text-canvas"
                  }`
                : `shrink-0 border border-line-strong px-4 py-1.5 text-[13px] font-medium text-ink transition-colors duration-200 ease-out group-hover:border-muted ${
                    actionClass ? "rounded-[var(--corner)]" : "rounded-full"
                  }`
            }
          >
            {isInstant ? "Book" : "Inquire"}
          </span>
        </div>
      </Link>
    </li>
  );
}

export function ServiceList({
  services,
  basePath,
  title = "Services",
  actionClass,
}: {
  services: Service[];
  basePath: string;
  /** Artists rename this — "The menu", "Prices", "What I do". */
  title?: string;
  actionClass?: string;
}) {
  if (services.length === 0) return null;

  return (
    <section id="services" className="mt-12 scroll-mt-6">
      <h2 className="font-page-display text-micro uppercase tracking-eyebrow text-faint">{title}</h2>
      <ul className="mt-4 flex flex-col gap-2.5">
        {services.map((service) => (
          <ServiceCard
            key={service.id}
            service={service}
            basePath={basePath}
            actionClass={actionClass}
          />
        ))}
      </ul>
    </section>
  );
}
