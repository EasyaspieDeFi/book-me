/**
 * Public pages live at /@slug. The "@" is part of the URL segment, not the
 * filesystem — a literal `app/@slug` directory would be read as a Next
 * parallel-route slot, so the route is `app/[handle]` and the "@" is stripped
 * here.
 */

/** "@lucyink" -> "lucyink". Returns null if the segment isn't a handle. */
export function parseHandle(segment: string): string | null {
  const decoded = decodeURIComponent(segment);
  if (!decoded.startsWith("@")) return null;
  const slug = decoded.slice(1).toLowerCase();
  // Same shape the signup form will enforce, so a link that renders is a link
  // that can be claimed.
  return /^[a-z0-9][a-z0-9._-]{1,29}$/.test(slug) ? slug : null;
}

/** "lucyink" -> "/@lucyink" */
export function handlePath(slug: string): string {
  return `/@${slug}`;
}

/**
 * Handles nobody may claim.
 *
 * Public pages live at /@slug so a real route can never actually be shadowed —
 * but "@login" or "@admin" would still be used to impersonate the product, and
 * the rest are reserved so future routes stay available.
 */
const RESERVED = new Set([
  "admin", "api", "app", "auth", "book", "booking", "bookings", "dashboard", "help",
  "login", "logout", "signup", "signin", "signout", "settings", "support", "about",
  "billing", "pricing", "terms", "privacy", "legal", "security", "status", "blog",
  "me", "my", "new", "null", "undefined", "root", "system", "static", "public",
  "assets", "media", "images", "img", "favicon", "robots", "sitemap", "well-known",
  "bookme", "book-me", "team", "shop", "shops", "artist", "artists",
]);

export type HandleCheck = { ok: true; slug: string } | { ok: false; error: string };

/** Validates a handle at signup. Same shape rule the public route enforces. */
export function validateHandle(raw: string): HandleCheck {
  const slug = raw.trim().toLowerCase().replace(/^@/, "");

  if (slug.length < 2) return { ok: false, error: "Too short — at least 2 characters." };
  if (slug.length > 30) return { ok: false, error: "Too long — 30 characters max." };
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(slug)) {
    return { ok: false, error: "Letters, numbers, dots, dashes and underscores. Must start with a letter or number." };
  }
  if (RESERVED.has(slug)) return { ok: false, error: "That handle is reserved." };

  // Round-trip against the public route's own parser, so a handle that
  // validates here is always resolvable at /@slug.
  if (parseHandle(`@${slug}`) !== slug) {
    return { ok: false, error: "That handle can't be used in a link." };
  }

  return { ok: true, slug };
}

/** Best-effort handle from a display name: "Lucy Ink" -> "lucyink". */
export function suggestHandle(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 30);
}
