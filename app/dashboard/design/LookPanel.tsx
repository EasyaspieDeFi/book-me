"use client";

import { useRef } from "react";
import { ChipRow, ColorField, Field, Panel, Slider, Toggle, inputClass } from "./controls";
import { HEADER_LAYOUTS, type Header, type HeaderLayout } from "@/lib/page/content";
import {
  AVATARS,
  BUTTONS,
  CORNERS,
  EFFECTS,
  FONT_PAIRS,
  HEADING_CASES,
  PORTFOLIO_LAYOUTS,
  PRESETS,
  TRACKING,
  contrastRatio,
  hexToRgb,
  type EffectId,
  type FontId,
  type HeadingCaseId,
  type Theme,
  type TrackingId,
} from "@/lib/page/theme";

/** Colours artists actually reach for, so the common case is one tap. */
const ACCENT_SWATCHES = [
  "#9b87ff",
  "#ff4ecd",
  "#ff5c39",
  "#ffd66b",
  "#3dff88",
  "#7df9ff",
  "#3f5c46",
  "#1b1b1b",
  "#f5f5f5",
];

const BACKGROUND_SWATCHES = [
  "#0c0c10",
  "#000000",
  "#151024",
  "#0a1a14",
  "#f6f3ec",
  "#ffffff",
  "#ffe6f4",
  "#eef1e8",
  "#ffeede",
];

export function LookPanel({
  theme,
  onChange,
  onUpload,
  uploading,
}: {
  theme: Theme;
  onChange: (patch: Partial<Theme>) => void;
  onUpload: (file: File, target: "background") => void;
  uploading: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  // Shown, not enforced: an artist is allowed a low-contrast accent, because
  // the accent is a button fill and the label on it is re-derived anyway. What
  // they are not allowed is unreadable body text, and that is handled upstream
  // in paletteFor().
  const accentOnCanvas = contrastRatio(hexToRgb(theme.accent), hexToRgb(theme.background));

  return (
    <>
      <Panel title="Start from a look" hint="Tap one, then change anything you like.">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((preset) => {
            const active = theme.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.theme)}
                aria-label={`${preset.label} look`}
                aria-pressed={active}
                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors duration-150 ${
                  active ? "border-accent" : "border-line active:border-muted"
                }`}
              >
                <span
                  aria-hidden
                  className="size-9 shrink-0 rounded-lg border border-line"
                  style={{
                    background: preset.theme.backgroundEnd
                      ? `linear-gradient(150deg, ${preset.theme.background}, ${preset.theme.backgroundEnd})`
                      : preset.theme.background,
                  }}
                >
                  <span
                    className="m-1 block size-3 rounded-full"
                    style={{ background: preset.theme.accent }}
                  />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px]">{preset.label}</span>
                  <span className="block text-[11px] text-faint">
                    {FONT_PAIRS[preset.theme.font].label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Colour"
        hint="Text, captions and hairlines are worked out from these two, so the page stays readable whatever you pick."
      >
        <ColorField
          label="Background"
          value={theme.background}
          onChange={(background) => onChange({ background })}
          swatches={BACKGROUND_SWATCHES}
        />

        <Toggle
          label="Fade to a second colour"
          checked={theme.backgroundEnd !== null}
          onChange={(on) =>
            onChange({ backgroundEnd: on ? shiftHue(theme.background) : null })
          }
        />
        {theme.backgroundEnd !== null && (
          <ColorField
            label="Fades to"
            value={theme.backgroundEnd}
            onChange={(backgroundEnd) => onChange({ backgroundEnd })}
          />
        )}

        <ColorField
          label="Accent"
          value={theme.accent}
          onChange={(accent) => onChange({ accent })}
          swatches={ACCENT_SWATCHES}
        />
        {accentOnCanvas < 2 && (
          <p className="mt-2 text-[12.5px] leading-relaxed text-warn">
            That accent is very close to your background — buttons will be hard to spot.
          </p>
        )}
      </Panel>

      <Panel title="Texture" hint="Drawn with CSS, so none of these slow your page down.">
        <ChipRow
          columns={4}
          value={theme.effect}
          onChange={(effect: EffectId) => onChange({ effect })}
          options={Object.entries(EFFECTS).map(([value, label]) => ({
            value: value as EffectId,
            label,
          }))}
        />
      </Panel>

      <Panel title="Background photo" hint="Optional. It sits behind everything, dimmed.">
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file, "background");
            e.target.value = "";
          }}
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
            className="h-11 flex-1 rounded-full border border-line text-[14px] font-medium disabled:opacity-40"
          >
            {uploading ? "Uploading…" : theme.backgroundImage ? "Replace photo" : "Choose a photo"}
          </button>
          {theme.backgroundImage && (
            <button
              type="button"
              onClick={() => onChange({ backgroundImage: null })}
              className="h-11 rounded-full border border-line px-4 text-[14px] text-muted"
            >
              Remove
            </button>
          )}
        </div>
        {theme.backgroundImage && (
          <Slider
            label="Dim"
            value={theme.backgroundDim}
            onChange={(backgroundDim) => onChange({ backgroundDim })}
          />
        )}
      </Panel>

      <Panel title="Type" hint="These change your name and headings. Body text is left alone so it stays readable.">
        <ChipRow
          columns={3}
          value={theme.font}
          onChange={(font: FontId) => onChange({ font })}
          options={Object.entries(FONT_PAIRS).map(([value, pair]) => ({
            value: value as FontId,
            label: pair.label,
          }))}
        />

        <Field label="Letter spacing">
          <div className="mt-1.5">
            <ChipRow
              columns={4}
              value={theme.tracking}
              onChange={(tracking: TrackingId) => onChange({ tracking })}
              options={Object.entries(TRACKING).map(([value, spec]) => ({
                value: value as TrackingId,
                label: spec.label,
              }))}
            />
          </div>
        </Field>

        <Field label="Capitals">
          <div className="mt-1.5">
            <ChipRow
              columns={2}
              value={theme.headingCase}
              onChange={(headingCase: HeadingCaseId) => onChange({ headingCase })}
              options={Object.entries(HEADING_CASES).map(([value, label]) => ({
                value: value as HeadingCaseId,
                label,
              }))}
            />
          </div>
        </Field>

        <Slider
          label="Heading size"
          value={theme.headingScale}
          onChange={(headingScale) => onChange({ headingScale })}
          min={70}
          max={160}
        />
      </Panel>

      <Panel title="Shapes">
        <Field label="Corners">
          <div className="mt-1.5">
            <ChipRow
              value={theme.corners}
              onChange={(corners) => onChange({ corners })}
              options={Object.entries(CORNERS).map(([value, label]) => ({
                value: value as Theme["corners"],
                label,
              }))}
            />
          </div>
        </Field>

        <Field label="Buttons">
          <div className="mt-1.5">
            <ChipRow
              value={theme.buttons}
              onChange={(buttons) => onChange({ buttons })}
              options={Object.entries(BUTTONS).map(([value, label]) => ({
                value: value as Theme["buttons"],
                label,
              }))}
            />
          </div>
        </Field>

        <Field label="Profile photo">
          <div className="mt-1.5">
            <ChipRow
              value={theme.avatar}
              onChange={(avatar) => onChange({ avatar })}
              options={Object.entries(AVATARS).map(([value, label]) => ({
                value: value as Theme["avatar"],
                label,
              }))}
            />
          </div>
        </Field>

        <Field label="Your photos">
          <div className="mt-1.5">
            <ChipRow
              value={theme.portfolioLayout}
              onChange={(portfolioLayout) => onChange({ portfolioLayout })}
              options={Object.entries(PORTFOLIO_LAYOUTS).map(([value, label]) => ({
                value: value as Theme["portfolioLayout"],
                label,
              }))}
            />
          </div>
        </Field>

        <Field label="Alignment">
          <div className="mt-1.5">
            <ChipRow
              columns={2}
              value={theme.align}
              onChange={(align) => onChange({ align })}
              options={[
                { value: "left" as const, label: "Left" },
                { value: "center" as const, label: "Centred" },
              ]}
            />
          </div>
        </Field>
      </Panel>
    </>
  );
}

export function HeaderPanel({
  header,
  displayName,
  bio,
  onChange,
  onIdentityChange,
  onUpload,
  uploading,
}: {
  header: Header;
  displayName: string;
  bio: string;
  onChange: (patch: Partial<Header>) => void;
  onIdentityChange: (patch: { displayName?: string; bio?: string }) => void;
  onUpload: (file: File, target: "cover" | "logo") => void;
  uploading: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  return (
    <>
      <Panel title="Top of the page">
        <ChipRow
          columns={2}
          value={header.layout}
          onChange={(layout: HeaderLayout) => onChange({ layout })}
          options={Object.entries(HEADER_LAYOUTS).map(([value, label]) => ({
            value: value as HeaderLayout,
            label,
          }))}
        />
      </Panel>

      <Panel title="Your words">
        <Field label="Name">
          <input
            className={inputClass}
            defaultValue={displayName}
            maxLength={80}
            onChange={(e) => onIdentityChange({ displayName: e.target.value })}
          />
        </Field>
        <Field label="Above your name">
          <input
            className={inputClass}
            defaultValue={header.tagline ?? ""}
            maxLength={80}
            placeholder="Fine-line tattoo · Portland"
            onChange={(e) => onChange({ tagline: e.target.value.trim() || null })}
          />
        </Field>
        <Field label="Bio">
          <textarea
            className={inputClass}
            rows={3}
            maxLength={600}
            defaultValue={bio}
            onChange={(e) => onIdentityChange({ bio: e.target.value })}
          />
        </Field>
        <Field label="Booking button">
          <input
            className={inputClass}
            defaultValue={header.ctaLabel ?? ""}
            maxLength={40}
            placeholder="Book now"
            onChange={(e) => onChange({ ctaLabel: e.target.value.trim() || null })}
          />
        </Field>
        <Toggle
          label="Show your Instagram"
          checked={header.showInstagram}
          onChange={(showInstagram) => onChange({ showInstagram })}
        />
      </Panel>

      <Panel
        title="Logo"
        hint="Shown instead of your name. A PNG with a see-through background works best — transparency is kept."
      >
        <input
          ref={logoInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file, "logo");
            e.target.value = "";
          }}
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => logoInput.current?.click()}
            className="h-11 flex-1 rounded-full border border-line text-[14px] font-medium disabled:opacity-40"
          >
            {uploading ? "Uploading…" : header.logoUrl ? "Replace logo" : "Upload a logo"}
          </button>
          {header.logoUrl && (
            <button
              type="button"
              onClick={() => onChange({ logoUrl: null })}
              className="h-11 rounded-full border border-line px-4 text-[14px] text-muted"
            >
              Remove
            </button>
          )}
        </div>
        {header.logoUrl && (
          <Slider
            label="Logo size"
            value={header.logoScale}
            onChange={(logoScale) => onChange({ logoScale })}
            min={25}
            max={100}
          />
        )}
      </Panel>

      <Panel
        title="Cover photo"
        hint="Used by the Big photo layout. Without one, your first portfolio photo is used."
      >
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUpload(file, "cover");
            e.target.value = "";
          }}
        />
        <div className="flex gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
            className="h-11 flex-1 rounded-full border border-line text-[14px] font-medium disabled:opacity-40"
          >
            {uploading ? "Uploading…" : header.coverUrl ? "Replace cover" : "Choose a cover"}
          </button>
          {header.coverUrl && (
            <button
              type="button"
              onClick={() => onChange({ coverUrl: null })}
              className="h-11 rounded-full border border-line px-4 text-[14px] text-muted"
            >
              Remove
            </button>
          )}
        </div>
      </Panel>
    </>
  );
}

/** A plausible gradient partner for a colour: same hue family, shifted. */
function shiftHue(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const lift = (c: number, amount: number) => Math.max(0, Math.min(255, Math.round(c + amount)));
  // Toward violet-blue, which flatters both dark and light grounds.
  return `#${[lift(r, 26), lift(g, -6), lift(b, 46)]
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;
}
