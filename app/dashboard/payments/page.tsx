import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { stripeIsConfigured } from "@/lib/billing/stripe";
import { platformFeeBps } from "@/lib/billing/connect";
import { ConnectPanel } from "./PaymentsClient";

export const metadata: Metadata = {
  title: "Payments",
  robots: { index: false, follow: false },
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const artist = await getArtist();
  if (!artist) redirect("/login");

  const [shop, handles] = await Promise.all([
    prisma.shop.findUnique({
      where: { id: artist.shopId },
      select: {
        stripeAccountId: true,
        stripeChargesEnabled: true,
        stripePayoutsEnabled: true,
      },
    }),
    prisma.payoutHandle.findMany({
      where: { shopId: artist.shopId, isActive: true },
      select: { provider: true, handle: true },
    }),
  ]);

  if (!shop) redirect("/dashboard");

  const params = await searchParams;
  const justReturned = typeof params.connected === "string" || typeof params.refresh === "string";
  const feeBps = platformFeeBps();

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-[32px] leading-tight tracking-tight">Payments</h1>
        <nav className="flex shrink-0 gap-4 text-[13px] text-muted">
          <Link href="/dashboard/settings" className="underline underline-offset-4">
            Settings
          </Link>
          <Link href="/dashboard" className="underline underline-offset-4">
            Bookings
          </Link>
        </nav>
      </header>

      <p className="mt-3 text-[14px] leading-relaxed text-muted">
        How clients pay their deposit. You can take cards, keep using Cash App and Venmo, or
        offer both.
      </p>

      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">Card payments</h2>

        {stripeIsConfigured() ? (
          <ConnectPanel
            connected={Boolean(shop.stripeAccountId)}
            chargesEnabled={shop.stripeChargesEnabled}
            payoutsEnabled={shop.stripePayoutsEnabled}
            feeBps={feeBps}
            checkOnLoad={justReturned}
          />
        ) : (
          <p className="mt-4 rounded-xl border border-line px-4 py-3 text-[13.5px] text-muted">
            Card payments aren&apos;t switched on for this deployment yet.
          </p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">
          Cash App, Venmo, Zelle
        </h2>

        {handles.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {handles.map((h) => (
              <li
                key={h.provider}
                className="flex items-center justify-between rounded-2xl border border-line p-4"
              >
                <span className="text-[15px] font-medium capitalize">
                  {h.provider.toLowerCase()}
                </span>
                <span className="text-[13px] text-muted">{h.handle}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-[13.5px] text-muted">No handles saved yet.</p>
        )}

        {/* The honest limitation, stated where the artist chooses. Fake payment
            screenshots are a known scam on both Cash App and Venmo, and there
            is no webhook that could ever catch one. */}
        <p className="mt-3 text-[12.5px] leading-relaxed text-faint">
          These can&apos;t be verified automatically — a client tells you they sent it and you
          confirm against your own phone. Card deposits confirm themselves.
        </p>
      </section>
    </main>
  );
}
