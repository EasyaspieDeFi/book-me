"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestMagicLink, signInWithPassword } from "./actions";

type Mode = "password" | "link";

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (sent) {
    return (
      <div className="mt-8 rounded-2xl border border-line p-5">
        <h2 className="text-[15px] font-medium">Check your email</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          If that address has an account, a sign-in link is on its way. It works once and expires in
          15 minutes.
        </p>
      </div>
    );
  }

  return (
    <form
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const data = new FormData(e.currentTarget);
        const email = String(data.get("email") ?? "");
        const password = String(data.get("password") ?? "");

        startTransition(async () => {
          if (mode === "link") {
            const result = await requestMagicLink({ email });
            if (result.ok) setSent(true);
            else setError(result.error);
            return;
          }

          const result = await signInWithPassword({ email, password });
          // The session cookie is already set; refresh so the server sees it and
          // /dashboard renders signed in rather than bouncing back here.
          if (result.ok) router.replace("/dashboard");
          else setError(result.error);
        });
      }}
    >
      <label className="block">
        <span className="text-[13px] text-muted">Email</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          autoFocus
          // 16px minimum, or iOS zooms the page on focus.
          className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] placeholder:text-faint focus:border-muted focus:outline-none"
        />
      </label>

      {mode === "password" && (
        <label className="mt-4 block">
          <span className="text-[13px] text-muted">Password</span>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            className="mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] placeholder:text-faint focus:border-muted focus:outline-none"
          />
        </label>
      )}

      {error && <p className="mt-4 text-[13.5px] text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out disabled:opacity-40"
      >
        {pending
          ? mode === "link"
            ? "Sending…"
            : "Signing in…"
          : mode === "link"
            ? "Email me a sign-in link"
            : "Sign in"}
      </button>

      <button
        type="button"
        onClick={() => {
          setMode(mode === "password" ? "link" : "password");
          setError(null);
        }}
        className="mt-4 block w-full text-center text-[12.5px] text-faint underline underline-offset-2 transition-colors duration-200 ease-out hover:text-muted"
      >
        {mode === "password" ? "Email me a sign-in link instead" : "Sign in with a password instead"}
      </button>

      {mode === "password" && (
        <p className="mt-3 text-center text-[12.5px] text-faint">
          No password yet? Use the link — you can set one in Settings.
        </p>
      )}
    </form>
  );
}
