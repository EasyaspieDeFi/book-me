import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getArtist } from "@/lib/auth/session";
import { Wordmark } from "@/components/brand/Wordmark";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = {
  title: "Start your page",
};

export default async function SignupPage() {
  if (await getArtist()) redirect("/dashboard");

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10">
      {/* The lockup doubles as the way back to the landing page: someone who
          arrived here from a peer's badge and wants to read more first has no
          other route out of this screen. */}
      <Wordmark className="text-muted" />

      <h1 className="mt-8 font-display text-[34px] leading-tight tracking-tight">
        Start your page
      </h1>
      <p className="mt-2 text-[15px] text-muted">
        A booking link for your bio. Takes about a minute.
      </p>

      <SignupForm />

      <p className="mt-8 text-center text-[13px] text-muted">
        Already have one?{" "}
        <Link href="/login" className="text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </main>
  );
}
