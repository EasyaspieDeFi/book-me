import Link from "next/link";
import { Mark } from "./Mark";
import { BRAND } from "@/lib/brand";

/**
 * The free-tier badge — the growth loop, rendered.
 *
 * Artists find this product by tapping this on a peer's page, so it is
 * deliberately not subtle. Two decisions matter here:
 *
 * 1. It inherits the artist's palette (`text-faint`, `border-line`, and a mark
 *    in their accent) rather than carrying stencil violet. A badge that fought
 *    every theme would be the first thing an artist asked us to remove, and the
 *    upgrade path is meant to be "pay to remove it", not "hate it".
 * 2. It is shaped like the mark's own silhouette — a stub, notches and all —
 *    which makes it read as an object to tap rather than as fine print.
 */
export function PoweredBadge({ slug }: { slug: string }) {
  return (
    <footer className="mt-14 px-5 text-center">
      <Link
        // Via /r rather than straight to "/", so the tap is attributable to the
        // page that produced it — and so it still reaches us from a custom
        // domain, where "/" is the artist's own page.
        href={`/r/${slug}`}
        className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[11px] uppercase tracking-eyebrow text-faint transition-colors duration-200 ease-out active:border-muted"
      >
        <Mark size={16} className="text-accent" />
        Booked with <span className="text-muted">{BRAND.name}</span>
      </Link>
    </footer>
  );
}
