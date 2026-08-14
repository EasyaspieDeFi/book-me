"use client";

import { useState, useTransition } from "react";
import { formatCents } from "@/lib/money";
import {
  attachDomain,
  buyDomain,
  detachDomain,
  saveRegistrant,
  searchDomains,
  setPrimaryDomain,
  type DomainOption,
} from "./actions";

const field =
  "mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint focus:border-muted focus:outline-none";

type ActionResult = { ok: true } | { ok: false; error: string };

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<ActionResult>) => {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await action();
      if (result.ok) setSaved(true);
      else setError(result.error);
    });
  };

  return { error, saved, pending, run };
}

// ---------------------------------------------------------------------------

export type DomainRow = {
  id: string;
  hostname: string;
  status: "PENDING_PAYMENT" | "REGISTERING" | "ACTIVE" | "FAILED";
  isPrimary: boolean;
  attached: boolean;
  expiresAt: string | null;
  lastError: string | null;
};

const STATUS_LABEL: Record<DomainRow["status"], string> = {
  PENDING_PAYMENT: "Waiting for payment",
  REGISTERING: "Setting up",
  ACTIVE: "Live",
  FAILED: "Didn't complete",
};

export function DomainList({
  domains,
  pageIsPublished,
}: {
  domains: DomainRow[];
  pageIsPublished: boolean;
}) {
  return (
    <ul className="mt-4 space-y-3">
      {domains.map((domain) => (
        <DomainCard key={domain.id} domain={domain} pageIsPublished={pageIsPublished} />
      ))}
    </ul>
  );
}

function DomainCard({
  domain,
  pageIsPublished,
}: {
  domain: DomainRow;
  pageIsPublished: boolean;
}) {
  const { error, pending, run } = useAction();
  const isLive = domain.status === "ACTIVE";

  return (
    <li className={`rounded-2xl border p-4 ${domain.isPrimary ? "border-muted" : "border-line"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{domain.hostname}</p>
          <p className="tabular mt-1 text-[12.5px] text-faint">
            {STATUS_LABEL[domain.status]}
            {domain.isPrimary && " · your address"}
            {!domain.attached && isLive && " · not pointed at your page"}
            {domain.expiresAt &&
              ` · renews ${new Date(domain.expiresAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}`}
          </p>
        </div>

        {isLive && domain.attached && (
          <a
            href={`https://${domain.hostname}`}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 text-[13px] text-muted underline underline-offset-4"
          >
            Open
          </a>
        )}
      </div>

      {/* A live domain in front of an unpublished page resolves to nothing the
          visitor can read. Worth saying here rather than letting the artist
          discover it by sending someone the link. */}
      {isLive && domain.attached && !pageIsPublished && (
        <p className="mt-2 text-[12.5px] text-amber-400">
          Your page is hidden, so this domain shows nothing yet.
        </p>
      )}

      {domain.status === "REGISTERING" && (
        <p className="mt-2 text-[12.5px] text-muted">
          Registering and setting up DNS. This page will show it as live when it&apos;s done.
        </p>
      )}

      {domain.lastError && (
        <p className="mt-2 text-[12.5px] leading-relaxed text-red-400">{domain.lastError}</p>
      )}

      {error && <p className="mt-2 text-[12.5px] text-red-400">{error}</p>}

      {isLive && (
        <div className="mt-3 flex flex-wrap gap-4">
          {!domain.attached && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => attachDomain(domain.id))}
              className="text-[12.5px] text-muted underline underline-offset-4 disabled:opacity-40"
            >
              Point at my page
            </button>
          )}

          {domain.attached && !domain.isPrimary && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setPrimaryDomain(domain.id))}
              className="text-[12.5px] text-muted underline underline-offset-4 disabled:opacity-40"
            >
              Make this my address
            </button>
          )}

          {domain.attached && (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => detachDomain(domain.id))}
              className="text-[12.5px] text-muted underline underline-offset-4 disabled:opacity-40"
            >
              Stop using it
            </button>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------

export function DomainSearch({ defaultQuery }: { defaultQuery: string }) {
  const [options, setOptions] = useState<DomainOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const query = String(new FormData(e.currentTarget).get("query") ?? "");
          setError(null);
          startTransition(async () => {
            const result = await searchDomains(query);
            if (result.ok) setOptions(result.options);
            else {
              setOptions(null);
              setError(result.error);
            }
          });
        }}
      >
        <label className="block">
          <span className="text-[13px] text-muted">Your name, or a full domain</span>
          <input
            name="query"
            defaultValue={defaultQuery}
            placeholder="lucyink"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={field}
          />
        </label>

        <button
          type="submit"
          disabled={pending}
          className="mt-4 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
        >
          {pending ? "Checking…" : "Check what's free"}
        </button>
      </form>

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

      {options && (
        <ul className="mt-4 space-y-2.5">
          {options.map((option) => (
            <li
              key={option.hostname}
              className={`flex items-center justify-between gap-3 rounded-2xl border border-line p-4 ${
                option.available ? "" : "opacity-50"
              }`}
            >
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium">{option.hostname}</p>
                <p className="tabular mt-1 text-[12.5px] text-faint">
                  {option.available && option.priceCents !== null
                    ? `${formatCents(option.priceCents)} ${option.message}`
                    : option.message}
                </p>
              </div>

              {option.available && option.priceCents !== null && (
                <button
                  type="button"
                  disabled={buying !== null}
                  onClick={() => {
                    setError(null);
                    setBuying(option.hostname);
                    startTransition(async () => {
                      const result = await buyDomain(option.hostname);
                      if (result.ok) {
                        // Stripe is a third-party host, so the redirect happens
                        // here rather than in the action.
                        window.location.href = result.url;
                      } else {
                        setError(result.error);
                        setBuying(null);
                      }
                    });
                  }}
                  className="shrink-0 rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-canvas disabled:opacity-40"
                >
                  {buying === option.hostname ? "Opening…" : "Buy"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export type RegistrantRow = {
  firstName: string;
  lastName: string;
  organizationName: string;
  email: string;
  phone: string;
  address1: string;
  address2: string | null;
  city: string;
  stateOrProvince: string;
  postalCode: string;
  countryCode: string;
};

export function RegistrantForm({
  profile,
  defaultEmail,
  startOpen,
}: {
  profile: RegistrantRow | null;
  defaultEmail: string;
  startOpen: boolean;
}) {
  const { error, saved, pending, run } = useAction();
  const [open, setOpen] = useState(startOpen);

  if (!open) {
    return (
      <div className="mt-4 rounded-2xl border border-line p-4">
        <p className="text-[15px] font-medium">
          {profile?.firstName} {profile?.lastName}
        </p>
        <p className="mt-1 text-[12.5px] text-faint">
          {[profile?.city, profile?.stateOrProvince, profile?.countryCode]
            .filter(Boolean)
            .join(", ")}
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 text-[12.5px] text-muted underline underline-offset-4"
        >
          Edit
        </button>
      </div>
    );
  }

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const value = (key: string) => String(d.get(key) ?? "");
        run(async () => {
          const result = await saveRegistrant({
            firstName: value("firstName"),
            lastName: value("lastName"),
            organizationName: value("organizationName"),
            email: value("email"),
            phone: value("phone"),
            address1: value("address1"),
            address2: value("address2"),
            city: value("city"),
            stateOrProvince: value("stateOrProvince"),
            postalCode: value("postalCode"),
            countryCode: value("countryCode"),
          });
          if (result.ok && profile) setOpen(false);
          return result;
        });
      }}
    >
      <div className="flex gap-3">
        <label className="block flex-1">
          <span className="text-[13px] text-muted">First name</span>
          <input name="firstName" defaultValue={profile?.firstName} required className={field} />
        </label>
        <label className="block flex-1">
          <span className="text-[13px] text-muted">Last name</span>
          <input name="lastName" defaultValue={profile?.lastName} required className={field} />
        </label>
      </div>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Business name (optional)</span>
        <input
          name="organizationName"
          defaultValue={profile?.organizationName}
          className={field}
        />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Email</span>
        <input
          name="email"
          type="email"
          defaultValue={profile?.email ?? defaultEmail}
          required
          className={field}
        />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Phone</span>
        <input
          name="phone"
          type="tel"
          defaultValue={profile?.phone}
          placeholder="+15551234567"
          required
          className={field}
        />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Street address</span>
        <input name="address1" defaultValue={profile?.address1} required className={field} />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Apartment, suite (optional)</span>
        <input name="address2" defaultValue={profile?.address2 ?? ""} className={field} />
      </label>

      <div className="flex gap-3">
        <label className="mt-4 block flex-1">
          <span className="text-[13px] text-muted">City</span>
          <input name="city" defaultValue={profile?.city} required className={field} />
        </label>
        <label className="mt-4 block flex-1">
          <span className="text-[13px] text-muted">State</span>
          <input
            name="stateOrProvince"
            defaultValue={profile?.stateOrProvince}
            required
            className={field}
          />
        </label>
      </div>

      <div className="flex gap-3">
        <label className="mt-4 block flex-1">
          <span className="text-[13px] text-muted">Postal code</span>
          <input name="postalCode" defaultValue={profile?.postalCode} required className={field} />
        </label>
        <label className="mt-4 block flex-1">
          <span className="text-[13px] text-muted">Country</span>
          <input
            name="countryCode"
            defaultValue={profile?.countryCode ?? "US"}
            maxLength={2}
            required
            className={`${field} uppercase`}
          />
        </label>
      </div>

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}
      {saved && <p className="mt-3 text-[13px] text-emerald-400">Saved</p>}

      <button
        type="submit"
        disabled={pending}
        className="mt-5 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
      >
        {pending ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}
