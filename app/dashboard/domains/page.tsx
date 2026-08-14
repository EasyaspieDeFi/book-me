import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getArtist } from "@/lib/auth/session";
import { handleLabel } from "@/lib/brand";
import { openSrsIsConfigured } from "@/lib/registrar/opensrs";
import { stripeIsConfigured } from "@/lib/billing/stripe";
import { registrantIsComplete } from "@/lib/domains/registrant";
import { DomainSearch, DomainList, RegistrantForm } from "./DomainsClient";

export const metadata: Metadata = {
  title: "Your domain",
  robots: { index: false, follow: false },
};

export default async function DomainsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const artist = await getArtist();
  if (!artist) redirect("/login");

  const [page, profile, domains, failures] = await Promise.all([
    prisma.page.findFirst({
      where: { shopId: artist.shopId },
      select: { id: true, slug: true, isPublished: true },
    }),
    prisma.registrarProfile.findUnique({ where: { shopId: artist.shopId } }),
    prisma.customDomain.findMany({
      where: { shopId: artist.shopId },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        hostname: true,
        status: true,
        isPrimary: true,
        pageId: true,
        registrationExpiresAt: true,
        lastError: true,
      },
    }),
    // Only orders that took money and then went wrong. A cancelled checkout is
    // not news, but a charge with no domain behind it is.
    prisma.domainPurchase.findMany({
      where: { shopId: artist.shopId, checkoutStatus: "COMPLETED", lastError: { not: null } },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, hostname: true, lastError: true },
    }),
  ]);

  if (!page) redirect("/dashboard");

  const params = await searchParams;
  const justBought = typeof params.bought === "string";
  const configured = openSrsIsConfigured() && stripeIsConfigured();
  const canBuy = configured && registrantIsComplete(profile);

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-20 pt-10">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-[32px] leading-tight tracking-tight">Your domain</h1>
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
        Your page is at{" "}
        <span className="text-ink">{handleLabel(page.slug)}</span>. Buy a domain here and it opens
        at your own name instead — we handle the setup.
      </p>

      {justBought && (
        <p className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-[13.5px] text-emerald-300">
          Payment received. Your domain is being set up — it usually takes a couple of minutes, and
          can take longer while the internet catches up.
        </p>
      )}

      {!configured && (
        <p className="mt-5 rounded-xl border border-line px-4 py-3 text-[13.5px] text-muted">
          Domain buying isn&apos;t switched on for this deployment yet.
        </p>
      )}

      {domains.length > 0 && (
        <Section title="Your domains">
          <DomainList
            domains={domains.map((domain) => ({
              id: domain.id,
              hostname: domain.hostname,
              status: domain.status,
              isPrimary: domain.isPrimary,
              attached: domain.pageId !== null,
              expiresAt: domain.registrationExpiresAt?.toISOString() ?? null,
              lastError: domain.lastError,
            }))}
            pageIsPublished={page.isPublished}
          />
        </Section>
      )}

      {failures.length > 0 && (
        <Section title="Needs attention">
          <ul className="mt-4 space-y-3">
            {failures.map((failure) => (
              <li key={failure.id} className="rounded-2xl border border-red-500/30 p-4">
                <p className="text-[15px] font-medium">{failure.hostname}</p>
                {/* The registrar's own words. Paraphrasing "this TLD requires a
                    local presence" into "something went wrong" helps nobody. */}
                <p className="mt-1 text-[12.5px] leading-relaxed text-red-400">
                  {failure.lastError}
                </p>
                <p className="mt-2 text-[12.5px] text-faint">
                  You were charged for this one. Reply to your receipt and we&apos;ll sort it out.
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {configured && (
        <Section title={registrantIsComplete(profile) ? "Registration details" : "First, your details"}>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            ICANN requires a real contact on every domain. We keep it private in the public
            directory, but it has to be accurate — a domain with a bad contact gets suspended.
          </p>
          <RegistrantForm
            profile={
              profile
                ? {
                    firstName: profile.firstName,
                    lastName: profile.lastName,
                    organizationName: profile.organizationName,
                    email: profile.email,
                    phone: profile.phone,
                    address1: profile.address1,
                    address2: profile.address2,
                    city: profile.city,
                    stateOrProvince: profile.stateOrProvince,
                    postalCode: profile.postalCode,
                    countryCode: profile.countryCode,
                  }
                : null
            }
            defaultEmail={artist.email}
            startOpen={!registrantIsComplete(profile)}
          />
        </Section>
      )}

      {canBuy && (
        <Section title="Find a domain">
          <DomainSearch defaultQuery={page.slug} />
        </Section>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-[11px] uppercase tracking-eyebrow text-faint">{title}</h2>
      {children}
    </section>
  );
}
