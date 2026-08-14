"use client";

import { useEffect } from "react";

/**
 * The last resort.
 *
 * `error.tsx` sits inside the root layout, so it cannot catch a failure in the
 * layout itself — a bad font load, a throw in the providers. When that happens
 * this replaces the entire document, which is why it renders its own `<html>`
 * and `<body>`.
 *
 * No shared components and no Tailwind classes here on purpose. If the root
 * layout failed, the stylesheet it pulls in may never have loaded, so anything
 * relying on it would render as unstyled text. Inline styles always work.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global error boundary]", error.digest ?? "", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0c0c10",
          color: "#fafafc",
          fontFamily: "system-ui, -apple-system, sans-serif",
          padding: "20px",
        }}
      >
        <div style={{ maxWidth: "24rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "24px", fontWeight: 500, margin: 0 }}>That didn&rsquo;t load.</h1>
          <p style={{ marginTop: "12px", fontSize: "15px", lineHeight: 1.6, opacity: 0.7 }}>
            Something went wrong on our end. Trying again usually works.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "28px",
              height: "48px",
              width: "100%",
              borderRadius: "999px",
              border: "none",
              background: "#9b87ff",
              color: "#0c0c10",
              fontSize: "15px",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {error.digest && (
            <p style={{ marginTop: "28px", fontSize: "12px", opacity: 0.45 }}>
              Reference: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
