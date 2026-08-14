"use client";

import { useState, useTransition } from "react";
import { handleLabel } from "@/lib/brand";
import { formatCents } from "@/lib/money";
import {
  blockDate,
  savePage,
  saveService,
  setPassword,
  setServiceActive,
  saveHours,
  unblockDate,
} from "./actions";

const field =
  "mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint focus:border-muted focus:outline-none";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type ServiceRow = {
  id: string;
  name: string;
  description: string | null;
  bookingMode: "INSTANT" | "INQUIRY";
  priceMode: "FIXED" | "FROM" | "QUOTE";
  priceCents: number | null;
  durationMinutes: number;
  depositCents: number | null;
  depositPercent: number | null;
  isActive: boolean;
};

export type PageRow = {
  displayName: string;
  bio: string | null;
  instagramHandle: string | null;
  isPublished: boolean;
  slug: string;
};

export type HoursRow = {
  timezone: string;
  bufferAfterMinutes: number;
  minNoticeHours: number;
  rules: { weekday: number; startTime: string; endTime: string }[];
  exceptions: { id: string; date: string; note: string | null }[];
};

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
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

function Status({ error, saved }: { error: string | null; saved: boolean }) {
  if (error) return <p className="mt-3 text-[13px] text-red-400">{error}</p>;
  if (saved) return <p className="mt-3 text-[13px] text-emerald-400">Saved</p>;
  return null;
}

// ---------------------------------------------------------------------------

export function PageSettings({ page }: { page: PageRow }) {
  const { error, saved, pending, run } = useAction();
  const [published, setPublished] = useState(page.isPublished);

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        run(() =>
          savePage({
            displayName: String(data.get("displayName") ?? ""),
            bio: String(data.get("bio") ?? ""),
            instagramHandle: String(data.get("instagramHandle") ?? ""),
            isPublished: published,
          })
        );
      }}
    >
      <label className="block">
        <span className="text-[13px] text-muted">Page name</span>
        <input name="displayName" defaultValue={page.displayName} required className={field} />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Bio</span>
        <textarea name="bio" rows={3} defaultValue={page.bio ?? ""} className={field} />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Instagram</span>
        <input
          name="instagramHandle"
          defaultValue={page.instagramHandle ?? ""}
          placeholder="yourhandle"
          className={field}
        />
      </label>

      <button
        type="button"
        onClick={() => setPublished((p) => !p)}
        className="mt-5 flex w-full items-center justify-between rounded-xl border border-line px-4 py-3.5 text-left"
      >
        <span>
          <span className="block text-[15px]">{published ? "Live" : "Hidden"}</span>
          <span className="mt-0.5 block text-[12.5px] text-muted">
            {published ? `${handleLabel(page.slug)} is public` : "Nobody can see your page yet"}
          </span>
        </span>
        <span
          className={`ml-3 h-6 w-11 shrink-0 rounded-full transition-colors ${published ? "bg-accent" : "bg-line"}`}
        >
          <span
            className={`block size-5 translate-y-0.5 rounded-full bg-canvas transition-transform ${published ? "translate-x-[22px]" : "translate-x-0.5"}`}
          />
        </span>
      </button>

      <Status error={error} saved={saved} />

      <button
        type="submit"
        disabled={pending}
        className="mt-5 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
      >
        {pending ? "Saving…" : "Save page"}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ServiceEditor({ services }: { services: ServiceRow[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);

  return (
    <div className="mt-4 space-y-3">
      {services.map((service) =>
        editing === service.id ? (
          <ServiceForm key={service.id} service={service} onDone={() => setEditing(null)} />
        ) : (
          <ServiceRowView key={service.id} service={service} onEdit={() => setEditing(service.id)} />
        )
      )}

      {editing === "new" ? (
        <ServiceForm onDone={() => setEditing(null)} />
      ) : (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="h-11 w-full rounded-full border border-line text-[14px] font-medium"
        >
          Add a service
        </button>
      )}
    </div>
  );
}

function ServiceRowView({ service, onEdit }: { service: ServiceRow; onEdit: () => void }) {
  const { error, pending, run } = useAction();

  return (
    <div className={`rounded-2xl border border-line p-4 ${service.isActive ? "" : "opacity-50"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-medium">{service.name}</h3>
          <p className="tabular mt-1 text-[12.5px] text-faint">
            {service.bookingMode === "INSTANT" ? "Instant" : "Inquiry"}
            {service.priceCents !== null && ` · ${formatCents(service.priceCents)}`}
            {service.depositCents !== null && ` · ${formatCents(service.depositCents)} deposit`}
            {service.depositPercent !== null && ` · ${service.depositPercent}% deposit`}
          </p>
        </div>
        <button type="button" onClick={onEdit} className="shrink-0 text-[13px] text-muted underline underline-offset-4">
          Edit
        </button>
      </div>

      {error && <p className="mt-2 text-[12.5px] text-red-400">{error}</p>}

      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => setServiceActive(service.id, !service.isActive))}
        className="mt-3 text-[12.5px] text-muted underline underline-offset-4 disabled:opacity-40"
      >
        {service.isActive ? "Hide from page" : "Show on page"}
      </button>
    </div>
  );
}

function ServiceForm({ service, onDone }: { service?: ServiceRow; onDone: () => void }) {
  const { error, pending, run } = useAction();
  const [mode, setMode] = useState(service?.bookingMode ?? "INSTANT");
  const [priceMode, setPriceMode] = useState(service?.priceMode ?? "FIXED");

  return (
    <form
      className="rounded-2xl border border-muted p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const num = (k: string) => {
          const raw = String(d.get(k) ?? "").trim();
          return raw === "" ? null : Number(raw);
        };
        const price = num("price");
        const depositAmount = num("depositAmount");
        const depositPercent = num("depositPercent");

        run(async () => {
          const result = await saveService({
            id: service?.id,
            name: String(d.get("name") ?? ""),
            description: String(d.get("description") ?? ""),
            bookingMode: mode,
            priceMode,
            priceCents: price === null ? null : Math.round(price * 100),
            durationMinutes: Math.round(Number(d.get("hours")) * 60),
            depositCents: depositAmount === null ? null : Math.round(depositAmount * 100),
            depositPercent,
          });
          if (result.ok) onDone();
          return result;
        });
      }}
    >
      <label className="block">
        <span className="text-[13px] text-muted">Name</span>
        <input name="name" defaultValue={service?.name} required className={field} />
      </label>

      <label className="mt-3 block">
        <span className="text-[13px] text-muted">Description</span>
        <textarea name="description" rows={2} defaultValue={service?.description ?? ""} className={field} />
      </label>

      <div className="mt-4">
        <span className="text-[13px] text-muted">How it&rsquo;s booked</span>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {(["INSTANT", "INQUIRY"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`h-11 rounded-xl border text-[14px] ${mode === m ? "border-ink bg-surface" : "border-line"}`}
            >
              {m === "INSTANT" ? "Instant book" : "Inquiry first"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <span className="text-[13px] text-muted">Price</span>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {(["FIXED", "FROM", "QUOTE"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPriceMode(m)}
              className={`h-11 rounded-xl border text-[13px] ${priceMode === m ? "border-ink bg-surface" : "border-line"}`}
            >
              {m === "FIXED" ? "Fixed" : m === "FROM" ? "From" : "Quote"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {priceMode !== "QUOTE" && (
          <label className="block">
            <span className="text-[13px] text-muted">Amount</span>
            <input
              name="price"
              type="number"
              min="0"
              step="any"
              defaultValue={service?.priceCents != null ? service.priceCents / 100 : ""}
              className={field}
            />
          </label>
        )}
        <label className="block">
          <span className="text-[13px] text-muted">Hours</span>
          <input
            name="hours"
            type="number"
            min="0.25"
            step="0.25"
            required
            defaultValue={(service?.durationMinutes ?? 60) / 60}
            className={field}
          />
        </label>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[13px] text-muted">Deposit $</span>
          <input
            name="depositAmount"
            type="number"
            min="0"
            step="any"
            defaultValue={service?.depositCents != null ? service.depositCents / 100 : ""}
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-[13px] text-muted">or %</span>
          <input
            name="depositPercent"
            type="number"
            min="0"
            max="100"
            step="1"
            defaultValue={service?.depositPercent ?? ""}
            className={field}
          />
        </label>
      </div>

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="h-11 flex-1 rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="h-11 flex-1 rounded-full border border-line text-[14px]">
          Cancel
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function HoursEditor({ hours }: { hours: HoursRow }) {
  const { error, saved, pending, run } = useAction();
  const [rules, setRules] = useState(() =>
    DAYS.map((_, weekday) => {
      const existing = hours.rules.find((r) => r.weekday === weekday);
      return {
        weekday,
        open: Boolean(existing),
        startTime: existing?.startTime ?? "10:00",
        endTime: existing?.endTime ?? "18:00",
      };
    })
  );

  return (
    <div className="mt-4">
      <div className="space-y-2">
        {rules.map((rule, i) => (
          <div key={rule.weekday} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setRules((prev) => prev.map((r, j) => (i === j ? { ...r, open: !r.open } : r)))
              }
              className={`h-10 w-14 shrink-0 rounded-xl border text-[13px] ${rule.open ? "border-ink bg-surface" : "border-line text-faint"}`}
            >
              {DAYS[rule.weekday]}
            </button>
            <input
              type="time"
              value={rule.startTime}
              disabled={!rule.open}
              onChange={(e) =>
                setRules((prev) => prev.map((r, j) => (i === j ? { ...r, startTime: e.target.value } : r)))
              }
              className="h-10 flex-1 rounded-xl border border-line bg-surface px-2.5 text-[15px] disabled:opacity-30"
            />
            <input
              type="time"
              value={rule.endTime}
              disabled={!rule.open}
              onChange={(e) =>
                setRules((prev) => prev.map((r, j) => (i === j ? { ...r, endTime: e.target.value } : r)))
              }
              className="h-10 flex-1 rounded-xl border border-line bg-surface px-2.5 text-[15px] disabled:opacity-30"
            />
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[13px] text-muted">Gap between (min)</span>
          <input
            id="buffer"
            type="number"
            min="0"
            max="120"
            step="5"
            defaultValue={hours.bufferAfterMinutes}
            className={field}
          />
        </label>
        <label className="block">
          <span className="text-[13px] text-muted">Notice (hours)</span>
          <input id="notice" type="number" min="0" step="1" defaultValue={hours.minNoticeHours} className={field} />
        </label>
      </div>

      <p className="mt-3 text-[12.5px] text-faint">Times are in {hours.timezone}.</p>

      <Status error={error} saved={saved} />

      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(() =>
            saveHours({
              timezone: hours.timezone,
              bufferAfterMinutes: Number(
                (document.getElementById("buffer") as HTMLInputElement)?.value ?? 0
              ),
              minNoticeHours: Number(
                (document.getElementById("notice") as HTMLInputElement)?.value ?? 0
              ),
              rules: rules
                .filter((r) => r.open)
                .map(({ weekday, startTime, endTime }) => ({ weekday, startTime, endTime })),
            })
          )
        }
        className="mt-5 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
      >
        {pending ? "Saving…" : "Save hours"}
      </button>

      <BlockedDates exceptions={hours.exceptions} />
    </div>
  );
}

function BlockedDates({ exceptions }: { exceptions: HoursRow["exceptions"] }) {
  const { error, pending, run } = useAction();

  return (
    <div className="mt-8">
      <h3 className="text-[11px] uppercase tracking-eyebrow text-faint">Days off</h3>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const form = e.currentTarget;
          run(async () => {
            const result = await blockDate(String(d.get("date") ?? ""), String(d.get("note") ?? ""));
            if (result.ok) form.reset();
            return result;
          });
        }}
      >
        <input name="date" type="date" required className="h-11 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px]" />
        <input name="note" placeholder="Guest spot" className="h-11 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px]" />
        <button type="submit" disabled={pending} className="h-11 shrink-0 rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink disabled:opacity-40">
          Block
        </button>
      </form>

      {error && <p className="mt-2 text-[13px] text-red-400">{error}</p>}

      {exceptions.length > 0 && (
        <ul className="mt-3 space-y-2">
          {exceptions.map((ex) => (
            <li key={ex.id} className="flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5">
              <span className="tabular text-[14px]">
                {ex.date}
                {ex.note && <span className="ml-2 text-[12.5px] text-muted">{ex.note}</span>}
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => unblockDate(ex.id))}
                className="text-[12.5px] text-muted underline underline-offset-4 disabled:opacity-40"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function PasswordSettings({ hasPassword }: { hasPassword: boolean }) {
  const { error, saved, pending, run } = useAction();
  const [done, setDone] = useState(hasPassword);

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const newPassword = String(data.get("newPassword") ?? "");
        const confirm = String(data.get("confirmPassword") ?? "");

        // Checked here rather than server-side: the server never needs to see a
        // second copy of the password to know the two boxes disagreed.
        if (newPassword !== confirm) {
          run(async () => ({ ok: false, error: "Those two passwords don't match." }));
          return;
        }

        run(async () => {
          const result = await setPassword({
            currentPassword: String(data.get("currentPassword") ?? ""),
            newPassword,
          });
          if (result.ok) {
            setDone(true);
            form.reset();
          }
          return result;
        });
      }}
    >
      <p className="text-[13px] leading-relaxed text-muted">
        {done
          ? "You can sign in with your email and password, or keep using a sign-in link."
          : "Set one to sign in without waiting for an email. Links keep working either way."}
      </p>

      {done && (
        <label className="mt-4 block">
          <span className="text-[13px] text-muted">Current password</span>
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            className={field}
          />
        </label>
      )}

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">{done ? "New password" : "Password"}</span>
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          className={field}
        />
      </label>

      <label className="mt-4 block">
        <span className="text-[13px] text-muted">Confirm password</span>
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={10}
          className={field}
        />
      </label>

      <p className="mt-2 text-[12.5px] text-faint">At least 10 characters.</p>

      <Status error={error} saved={saved} />

      <button
        type="submit"
        disabled={pending}
        className="mt-5 h-11 w-full rounded-full bg-accent text-[14px] font-medium text-accent-ink disabled:opacity-40"
      >
        {pending ? "Saving…" : done ? "Change password" : "Set password"}
      </button>

      {done && (
        <p className="mt-3 text-center text-[12.5px] text-faint">
          Changing this signs you out everywhere else.
        </p>
      )}
    </form>
  );
}
