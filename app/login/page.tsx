import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getArtist } from "@/lib/auth/session";
import { Wordmark } from "@/components/brand/Wordmark";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getArtist()) redirect("/dashboard");

  const { error } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 pb-16">
      <Wordmark className="mb-8 text-muted" />

      <h1 className="font-display text-[34px] leading-tight tracking-tight">Sign in</h1>
      <p className="mt-2 text-[15px] text-muted">Manage your bookings and deposits.</p>

      {error === "link" && (
        <p className="mt-5 rounded-xl border border-red-400/30 px-4 py-3 text-[13.5px] text-red-400">
          That sign-in link has expired or was already used. Request a new one.
        </p>
      )}

      <LoginForm />
    </main>
  );
}
