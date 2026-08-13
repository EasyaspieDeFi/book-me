import Link from "next/link";
import { Mark } from "./Mark";
import { BRAND } from "@/lib/brand";

/**
 * The lockup: mark, then name, on one baseline.
 *
 * The name is set in the body face rather than the display serif on purpose.
 * The serif is the *artist's* register in this product — it carries their name
 * at 42px on their page — and putting the product's own name in it would have
 * the two competing for the same voice. Ours is quieter than theirs everywhere
 * except the landing page.
 */
export function Wordmark({
  size = "sm",
  href = "/",
  className = "",
}: {
  size?: "sm" | "lg";
  /** Pass null for a lockup that is not a link (e.g. inside an email header). */
  href?: string | null;
  className?: string;
}) {
  const large = size === "lg";

  const inner = (
    <>
      <Mark size={large ? 26 : 18} className="text-accent" />
      <span
        className={`font-medium tracking-tight ${large ? "text-[19px]" : "text-[15px]"}`}
        // Tightened because the hyphen is doing structural work in this name:
        // "book - me" reads as two words, "book-me" as one.
        style={{ letterSpacing: "-0.02em" }}
      >
        {BRAND.name}
      </span>
    </>
  );

  const classes = `inline-flex items-center ${large ? "gap-2.5" : "gap-2"} ${className}`;

  if (!href) return <span className={classes}>{inner}</span>;

  return (
    <Link href={href} className={`${classes} transition-opacity duration-200 ease-out active:opacity-70`}>
      {inner}
    </Link>
  );
}
