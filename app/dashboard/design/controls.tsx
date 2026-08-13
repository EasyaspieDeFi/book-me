"use client";

import { useId } from "react";

/**
 * The editor's vocabulary of controls.
 *
 * Every one of these is a tap, a slider, or a colour well — there is no free
 * text where a choice will do, and no control smaller than 44px. The person
 * using this is an artist between clients, on a phone, with one hand.
 */

export function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-5 first:border-t-0">
      <h3 className="text-[11px] uppercase tracking-eyebrow text-faint">{title}</h3>
      {hint && <p className="mt-1.5 text-[12.5px] leading-relaxed text-faint">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mt-3 block first:mt-0">
      <span className="text-[13px] text-muted">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "mt-1.5 w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] " +
  "placeholder:text-faint focus:border-muted focus:outline-none";

/**
 * A row of mutually exclusive options. Wraps rather than scrolls: a horizontal
 * scroller hides choices, and an artist who cannot see that "Terminal" exists
 * will never pick it.
 */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  columns = 3,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onChange: (value: T) => void;
  columns?: number;
}) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={`min-h-[44px] rounded-xl border px-2 py-2 text-[13px] leading-tight transition-colors duration-150 ${
            value === option.value
              ? "border-accent bg-accent/10 text-ink"
              : "border-line text-muted active:border-muted"
          }`}
        >
          {option.label}
          {option.hint && <span className="mt-0.5 block text-[11px] text-faint">{option.hint}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A colour well plus its hex.
 *
 * Both halves edit the same value because artists arrive with both: one has a
 * brand hex from their logo, the next just wants to poke at a wheel until it
 * feels right.
 */
export function ColorField({
  label,
  value,
  onChange,
  swatches = [],
  onClear,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  swatches?: string[];
  onClear?: () => void;
}) {
  const id = useId();

  return (
    <div className="mt-4 first:mt-0">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] text-muted">
          {label}
        </label>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="text-[12.5px] text-faint underline underline-offset-4"
          >
            Remove
          </button>
        )}
      </div>

      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // Native colour input, deliberately: it is the one picker that is
          // already good on both iOS and Android, and it costs nothing to ship.
          className="size-11 shrink-0 cursor-pointer rounded-xl border border-line bg-surface p-1"
        />
        <input
          type="text"
          // Uncontrolled, and remounted by `key` whenever the value changes
          // elsewhere (a swatch, a preset, the colour well). A controlled field
          // would reject half-typed hexes and fight the keyboard; this way the
          // field accepts anything and only commits what parses.
          key={value}
          defaultValue={value}
          onChange={(e) => {
            const next = e.target.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(next)) onChange(next.toLowerCase());
          }}
          spellCheck={false}
          className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 font-mono text-[15px] uppercase"
        />
      </div>

      {swatches.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {swatches.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={hex}
              onClick={() => onChange(hex)}
              style={{ background: hex }}
              className={`size-8 rounded-full border transition-transform duration-150 active:scale-95 ${
                value.toLowerCase() === hex.toLowerCase() ? "border-ink" : "border-line"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-left first:mt-0"
    >
      <span className="min-w-0">
        <span className="block text-[14.5px]">{label}</span>
        {hint && <span className="mt-0.5 block text-[12px] text-faint">{hint}</span>}
      </span>
      <span
        className={`h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-line"}`}
      >
        <span
          className={`block size-5 translate-y-0.5 rounded-full bg-canvas transition-transform ${
            checked ? "translate-x-[22px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  suffix = "%",
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] text-muted">{label}</span>
        <span className="tabular text-[12.5px] text-faint">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-11 w-full accent-[rgb(var(--accent))]"
      />
    </div>
  );
}

/** A small destructive/secondary text button. */
export function TextButton({
  children,
  onClick,
  tone = "muted",
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: "muted" | "bad";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12.5px] underline underline-offset-4 ${tone === "bad" ? "text-bad" : "text-muted"}`}
    >
      {children}
    </button>
  );
}
