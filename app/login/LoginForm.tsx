"use client";

import { useState, useTransition } from "react";
import { requestMagicLink } from "./actions";

export function LoginForm() {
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
        const email = String(new FormData(e.currentTarget).get("email") ?? "");
        startTransition(async () => {
          const result = await requestMagicLink({ email });
          if (result.ok) setSent(true);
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

      {error && <p className="mt-4 text-[13.5px] text-red-400">{error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-accent text-[15px] font-medium text-accent-ink transition-opacity duration-200 ease-out disabled:opacity-40"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>

      <p className="mt-4 text-center text-[12.5px] text-faint">
        No password. We email you a link each time.
      </p>
    </form>
  );
}
