"use client";

import { useSyncExternalStore } from "react";
import { resolveViewerTimeZone } from "@/lib/timezone";

/**
 * The viewer's IANA timezone — null on the server, resolved in the browser.
 *
 * `useSyncExternalStore` rather than an effect: it takes an explicit server
 * snapshot, so the markup React renders on the server and the markup it
 * hydrates against agree by construction. Setting state in an effect would
 * reach the same screen via an extra render pass, which is what
 * react-hooks/set-state-in-effect is warning about.
 */

// A session's timezone does not change under us, so there is nothing to
// subscribe to; the unsubscribe is a no-op.
const subscribe = () => () => {};

// Returns the same string on every call, so Object.is keeps React stable.
const getClientSnapshot = () => resolveViewerTimeZone();
const getServerSnapshot = () => null;

export function useViewerTimeZone(): string | null {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}
