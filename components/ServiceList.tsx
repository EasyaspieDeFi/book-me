import Link from "next/link";
import { formatCents, formatDuration, formatServicePrice, resolveDepositCents } from "@/lib/money";

type Service = {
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
 */
function ServiceRow({ service, handle }: { service: Service; handle: string }) {
  const price = formatServicePrice(service);
  const deposit = resolveDepositCents(service);
  const isInstant = service.bookingMode === "INSTANT";

  const meta = [
    isInstant ? formatDuration(service.durationMinutes) : "Duration set after quote",
    deposit !== null && deposit > 0 ? `${formatCents(deposit)} deposit` : null,
  ].filter(Boolean);

  return (
    <li>
      <Link
        href={`/${handle}/book/${service.id}`}
        className="group flex items-start justify-between gap-5 border-t border-line py-5 transition-colors duration-200 ease-out active:bg-surface/60"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <h3 className="text-[17px] font-medium leading-tight tracking-tight">{service.name}</h3>
            {!isInstant && (
              <span className="shrink-0 text-[10px] uppercase tracking-eyebrow text-faint">
                Quote
              </span>
            )}
          </div>

          {service.description && (
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{service.description}</p>
          )}

          <p className="tabular mt-2 text-[12.5px] text-faint">{meta.join(" · ")}</p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2.5">
          <span className="tabular whitespace-nowrap text-[15px] font-medium">
            {price ?? <span className="text-muted">—</span>}
          </span>
          <span
            className={
              isInstant
                ? "rounded-full bg-accent px-4 py-1.5 text-[13px] font-medium text-accent-ink transition-opacity duration-200 ease-out group-active:opacity-80"
                : "rounded-full border border-line px-4 py-1.5 text-[13px] font-medium text-ink transition-colors duration-200 ease-out group-active:border-muted"
            }
          >
            {isInstant ? "Book" : "Inquire"}
          </span>
        </div>
      </Link>
    </li>
  );
}

export function ServiceList({ services, handle }: { services: Service[]; handle: string }) {
  if (services.length === 0) return null;

  return (
    <section id="services" aria-label="Services" className="mt-14 scroll-mt-6">
      <h2 className="font-display text-[11px] uppercase tracking-eyebrow text-faint">Services</h2>
      <ul className="mt-4 border-b border-line">
        {services.map((service) => (
          <ServiceRow key={service.id} service={service} handle={handle} />
        ))}
      </ul>
    </section>
  );
}
