import { cache } from "react";

/**
 * One "now" per request.
 *
 * `cache()` memoises for the lifetime of a single server render, so every
 * caller in a request sees the same instant. That is both what React's purity
 * rule wants — reading the clock during render is otherwise non-idempotent —
 * and more correct: a page that called `new Date()` twice could classify a
 * booking as upcoming in one comparison and past in the next.
 */
export const requestNow = cache((): Date => new Date());

/** `requestNow()` shifted back by whole days, for "last N days" windows. */
export function daysAgo(days: number): Date {
  return new Date(requestNow().getTime() - days * 24 * 60 * 60 * 1000);
}
