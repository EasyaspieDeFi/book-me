/**
 * Which self-service actions a booking status allows.
 *
 * Deliberately NOT in the actions file: a `"use server"` module may only
 * export async functions, so shared constants have to live somewhere neutral
 * that both the server actions and the page can import.
 *
 * Cancelling and rescheduling are separate permissions. An INQUIRY has no time
 * to move, but a client must still be able to withdraw it — otherwise the only
 * way out is a DM to the artist, which is the thing this product removes.
 */

export const CANCELLABLE = ["INQUIRY", "QUOTED", "PENDING_DEPOSIT", "CONFIRMED"] as const;
export const RESCHEDULABLE = ["QUOTED", "PENDING_DEPOSIT", "CONFIRMED"] as const;

export function canCancelStatus(status: string): boolean {
  return (CANCELLABLE as readonly string[]).includes(status);
}

export function canRescheduleStatus(status: string): boolean {
  return (RESCHEDULABLE as readonly string[]).includes(status);
}
