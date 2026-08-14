"use client";

import { useRef, useState } from "react";
import { ChipRow, Field, Panel, Toggle, TextButton, inputClass } from "./controls";
import {
  SECTION_META,
  SINGLETON_TYPES,
  blankSection,
  moveSection,
  removeSection,
  updateSection,
  type Section,
  type SectionType,
} from "@/lib/page/content";
import { BANDS, type BandId } from "@/lib/page/theme";

/**
 * The block list.
 *
 * Reordering is arrows rather than drag-and-drop. Drag on a touch screen
 * fights the page scroll, needs a library, and is unusable one-handed — and
 * these lists are five items long, where two taps beats a gesture that has to
 * be learned.
 */
export function BlocksPanel({
  sections,
  onChange,
  onUploadImage,
  uploading,
}: {
  sections: Section[];
  onChange: (sections: Section[]) => void;
  onUploadImage: (file: File, sectionId: string) => void;
  uploading: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);

  const addable = (Object.keys(SECTION_META) as SectionType[]).filter(
    (type) => !SINGLETON_TYPES.includes(type)
  );

  return (
    <>
      <Panel title="Blocks" hint="Everything on your page, in order.">
        <ul className="space-y-2">
          {sections.map((section, index) => {
            const meta = SECTION_META[section.type];
            const isOpen = open === section.id;
            const locked = SINGLETON_TYPES.includes(section.type);

            return (
              <li key={section.id} className="rounded-xl border border-line">
                <div className="flex items-center gap-1 p-2">
                  <div className="flex flex-col">
                    <button
                      type="button"
                      aria-label="Move up"
                      disabled={index === 0}
                      onClick={() => onChange(moveSection(sections, section.id, -1))}
                      className="px-2 text-[13px] leading-4 text-muted disabled:opacity-25"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="Move down"
                      disabled={index === sections.length - 1}
                      onClick={() => onChange(moveSection(sections, section.id, 1))}
                      className="px-2 text-[13px] leading-4 text-muted disabled:opacity-25"
                    >
                      ↓
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : section.id)}
                    className={`flex min-w-0 flex-1 items-center gap-2.5 px-1 py-2 text-left ${
                      section.enabled ? "" : "opacity-45"
                    }`}
                  >
                    <span aria-hidden>{meta.emoji}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px]">
                        {sectionLabel(section)}
                      </span>
                      <span className="block truncate text-[11.5px] text-faint">{meta.hint}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={section.enabled}
                    aria-label={section.enabled ? "Hide block" : "Show block"}
                    onClick={() =>
                      onChange(updateSection(sections, section.id, { enabled: !section.enabled }))
                    }
                    className={`mr-1 h-6 w-11 shrink-0 rounded-full transition-colors ${
                      section.enabled ? "bg-accent" : "bg-line"
                    }`}
                  >
                    <span
                      className={`block size-5 translate-y-0.5 rounded-full bg-canvas transition-transform ${
                        section.enabled ? "translate-x-[22px]" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>

                {isOpen && (
                  <div className="border-t border-line p-3">
                    <SectionEditor
                      section={section}
                      onChange={(patch) => onChange(updateSection(sections, section.id, patch))}
                      onUploadImage={(file) => onUploadImage(file, section.id)}
                      uploading={uploading}
                    />

                    {/* Offered on every block, including the two live ones —
                        banding the services menu is one of the easiest ways to
                        make it read as the main event on the page. */}
                    <Field label="Background">
                      <div className="mt-1.5">
                        <ChipRow
                          columns={4}
                          value={section.band}
                          onChange={(band: BandId) => onChange(updateSection(sections, section.id, { band }))}
                          options={Object.entries(BANDS).map(([value, label]) => ({
                            value: value as BandId,
                            label,
                          }))}
                        />
                      </div>
                    </Field>

                    {!locked && (
                      <div className="mt-4">
                        <TextButton
                          tone="bad"
                          onClick={() => {
                            setOpen(null);
                            onChange(removeSection(sections, section.id));
                          }}
                        >
                          Delete this block
                        </TextButton>
                      </div>
                    )}
                    {locked && (
                      <p className="mt-3 text-[12px] leading-relaxed text-faint">
                        This one shows live data, so it can be hidden but not deleted. Edit what&rsquo;s
                        in it from Settings.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title="Add a block">
        <div className="grid grid-cols-2 gap-2">
          {addable.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                const section = blankSection(type);
                onChange([...sections, section]);
                setOpen(section.id);
              }}
              className="flex min-h-[52px] items-center gap-2.5 rounded-xl border border-line px-3 py-2 text-left active:border-muted"
            >
              <span aria-hidden>{SECTION_META[type].emoji}</span>
              <span className="min-w-0">
                <span className="block truncate text-[13.5px]">{SECTION_META[type].label}</span>
                <span className="block truncate text-[11px] text-faint">
                  {SECTION_META[type].hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      </Panel>
    </>
  );
}

function sectionLabel(section: Section): string {
  if ("title" in section && section.title) return section.title;
  if (section.type === "announcement" && section.text) return section.text;
  if (section.type === "quote" && section.text) return `“${section.text.slice(0, 28)}…”`;
  return SECTION_META[section.type].label;
}

// ---------------------------------------------------------------------------

function SectionEditor({
  section,
  onChange,
  onUploadImage,
  uploading,
}: {
  section: Section;
  onChange: (patch: Partial<Section>) => void;
  onUploadImage: (file: File) => void;
  uploading: boolean;
}) {
  switch (section.type) {
    case "portfolio":
    case "services":
      return (
        <Field label="Heading">
          <input
            className={inputClass}
            maxLength={60}
            defaultValue={section.title ?? ""}
            placeholder={section.type === "services" ? "Services" : "No heading"}
            onChange={(e) => onChange({ title: e.target.value.trim() || null })}
          />
        </Field>
      );

    case "text":
      return (
        <>
          <Field label="Heading">
            <input
              className={inputClass}
              maxLength={60}
              defaultValue={section.title ?? ""}
              onChange={(e) => onChange({ title: e.target.value.trim() || null })}
            />
          </Field>
          <Field label="Words">
            <textarea
              className={inputClass}
              rows={5}
              maxLength={2000}
              defaultValue={section.body}
              placeholder="Deposits are non-refundable but move with you if you reschedule 48h ahead…"
              onChange={(e) => onChange({ body: e.target.value })}
            />
          </Field>
        </>
      );

    case "announcement":
      return (
        <>
          <Field label="Emoji">
            <input
              className={inputClass}
              maxLength={8}
              defaultValue={section.emoji ?? ""}
              onChange={(e) => onChange({ emoji: e.target.value.trim() || null })}
            />
          </Field>
          <Field label="Message">
            <input
              className={inputClass}
              maxLength={280}
              defaultValue={section.text}
              onChange={(e) => onChange({ text: e.target.value })}
            />
          </Field>
        </>
      );

    case "quote":
      return (
        <>
          <Field label="What they said">
            <textarea
              className={inputClass}
              rows={3}
              maxLength={400}
              defaultValue={section.text}
              onChange={(e) => onChange({ text: e.target.value })}
            />
          </Field>
          <Field label="Who said it">
            <input
              className={inputClass}
              maxLength={80}
              defaultValue={section.attribution ?? ""}
              placeholder="Dani, client since 2023"
              onChange={(e) => onChange({ attribution: e.target.value.trim() || null })}
            />
          </Field>
        </>
      );

    case "divider":
      return (
        <ChipRow
          value={section.style}
          onChange={(style) => onChange({ style })}
          options={[
            { value: "line" as const, label: "Line" },
            { value: "dots" as const, label: "Dots" },
            { value: "sparkle" as const, label: "Sparkle" },
          ]}
        />
      );

    case "links":
      return (
        <>
          <Field label="Heading">
            <input
              className={inputClass}
              maxLength={60}
              defaultValue={section.title ?? ""}
              onChange={(e) => onChange({ title: e.target.value.trim() || null })}
            />
          </Field>

          <ul className="mt-3 space-y-2">
            {section.items.map((item, index) => (
              <li key={index} className="rounded-xl border border-line p-2.5">
                <div className="flex gap-2">
                  <input
                    aria-label="Emoji"
                    className="h-11 w-12 shrink-0 rounded-xl border border-line bg-surface text-center text-[16px]"
                    maxLength={8}
                    defaultValue={item.emoji ?? ""}
                    onChange={(e) =>
                      onChange({
                        items: replaceAt(section.items, index, {
                          ...item,
                          emoji: e.target.value.trim() || null,
                        }),
                      })
                    }
                  />
                  <input
                    aria-label="Label"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[16px]"
                    placeholder="TikTok"
                    maxLength={60}
                    defaultValue={item.label}
                    onChange={(e) =>
                      onChange({
                        items: replaceAt(section.items, index, { ...item, label: e.target.value }),
                      })
                    }
                  />
                </div>
                <input
                  aria-label="Link"
                  className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[16px]"
                  placeholder="@yourhandle, a link, or an email"
                  maxLength={500}
                  defaultValue={item.url}
                  onChange={(e) =>
                    onChange({
                      items: replaceAt(section.items, index, { ...item, url: e.target.value }),
                    })
                  }
                />
                <div className="mt-2 flex items-center gap-4">
                  <TextButton
                    onClick={() => onChange({ items: swap(section.items, index, -1) })}
                  >
                    Move up
                  </TextButton>
                  <TextButton onClick={() => onChange({ items: swap(section.items, index, 1) })}>
                    Move down
                  </TextButton>
                  <TextButton
                    tone="bad"
                    onClick={() =>
                      onChange({ items: section.items.filter((_, i) => i !== index) })
                    }
                  >
                    Remove
                  </TextButton>
                </div>
              </li>
            ))}
          </ul>

          {section.items.length < 20 && (
            <button
              type="button"
              onClick={() =>
                onChange({ items: [...section.items, { label: "", url: "", emoji: null }] })
              }
              className="mt-3 h-11 w-full rounded-full border border-line text-[14px] font-medium"
            >
              Add a link
            </button>
          )}
        </>
      );

    case "faq":
      return (
        <>
          <Field label="Heading">
            <input
              className={inputClass}
              maxLength={60}
              defaultValue={section.title ?? ""}
              onChange={(e) => onChange({ title: e.target.value.trim() || null })}
            />
          </Field>

          <ul className="mt-3 space-y-2">
            {section.items.map((item, index) => (
              <li key={index} className="rounded-xl border border-line p-2.5">
                <input
                  aria-label="Question"
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[16px]"
                  placeholder="Do you take walk-ins?"
                  maxLength={160}
                  defaultValue={item.q}
                  onChange={(e) =>
                    onChange({
                      items: replaceAt(section.items, index, { ...item, q: e.target.value }),
                    })
                  }
                />
                <textarea
                  aria-label="Answer"
                  className="mt-2 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-[16px]"
                  rows={3}
                  maxLength={1000}
                  defaultValue={item.a}
                  onChange={(e) =>
                    onChange({
                      items: replaceAt(section.items, index, { ...item, a: e.target.value }),
                    })
                  }
                />
                <div className="mt-2 flex items-center gap-4">
                  <TextButton onClick={() => onChange({ items: swap(section.items, index, -1) })}>
                    Move up
                  </TextButton>
                  <TextButton onClick={() => onChange({ items: swap(section.items, index, 1) })}>
                    Move down
                  </TextButton>
                  <TextButton
                    tone="bad"
                    onClick={() => onChange({ items: section.items.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </TextButton>
                </div>
              </li>
            ))}
          </ul>

          {section.items.length < 20 && (
            <button
              type="button"
              onClick={() => onChange({ items: [...section.items, { q: "", a: "" }] })}
              className="mt-3 h-11 w-full rounded-full border border-line text-[14px] font-medium"
            >
              Add a question
            </button>
          )}
        </>
      );

    case "pricelist":
      return (
        <>
          <Field label="Heading">
            <input
              className={inputClass}
              maxLength={60}
              defaultValue={section.title ?? ""}
              onChange={(e) => onChange({ title: e.target.value.trim() || null })}
            />
          </Field>

          <ul className="mt-3 space-y-2">
            {section.rows.map((row, index) => (
              <li
                key={index}
                className={`rounded-xl border p-2.5 ${
                  row.kind === "heading" ? "border-accent/50 bg-accent/5" : "border-line"
                }`}
              >
                <div className="flex gap-2">
                  <input
                    aria-label={row.kind === "heading" ? "Category" : "What it is"}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[16px]"
                    placeholder={row.kind === "heading" ? "Colour" : "Full highlight"}
                    maxLength={80}
                    defaultValue={row.label}
                    onChange={(e) =>
                      onChange({
                        rows: replaceAt(section.rows, index, { ...row, label: e.target.value }),
                      })
                    }
                  />
                  {row.kind === "item" && (
                    <input
                      aria-label="Price"
                      className="h-11 w-24 shrink-0 rounded-xl border border-line bg-surface px-3 text-[16px]"
                      // Free text, not a number field: "from $150" and "+$25"
                      // are both things a real price card says, and a numeric
                      // input cannot hold either.
                      placeholder="$425"
                      maxLength={24}
                      defaultValue={row.price}
                      onChange={(e) =>
                        onChange({
                          rows: replaceAt(section.rows, index, { ...row, price: e.target.value }),
                        })
                      }
                    />
                  )}
                </div>
                <div className="mt-2 flex items-center gap-4">
                  <TextButton onClick={() => onChange({ rows: swap(section.rows, index, -1) })}>
                    Move up
                  </TextButton>
                  <TextButton onClick={() => onChange({ rows: swap(section.rows, index, 1) })}>
                    Move down
                  </TextButton>
                  <TextButton
                    tone="bad"
                    onClick={() => onChange({ rows: section.rows.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </TextButton>
                </div>
              </li>
            ))}
          </ul>

          {section.rows.length < 80 && (
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange({ rows: [...section.rows, { kind: "item", label: "", price: "" }] })
                }
                className="h-11 flex-1 rounded-full border border-line text-[14px] font-medium"
              >
                Add a price
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({ rows: [...section.rows, { kind: "heading", label: "", price: "" }] })
                }
                className="h-11 flex-1 rounded-full border border-line text-[14px] font-medium"
              >
                Add a category
              </button>
            </div>
          )}

          <Field label="Note at the bottom">
            <textarea
              className={inputClass}
              rows={2}
              maxLength={400}
              defaultValue={section.footnote}
              placeholder="Prices reflect standard length. Longer or denser hair may cost more — confirmed at consultation."
              onChange={(e) => onChange({ footnote: e.target.value })}
            />
          </Field>
        </>
      );

    case "image":
      return (
        <ImageEditor
          section={section}
          onChange={onChange}
          onUploadImage={onUploadImage}
          uploading={uploading}
        />
      );
  }
}

/** Its own component so the file input can hold a ref — hooks cannot live
 *  inside a branch of the switch above. */
function ImageEditor({
  section,
  onChange,
  onUploadImage,
  uploading,
}: {
  section: Extract<Section, { type: "image" }>;
  onChange: (patch: Partial<Section>) => void;
  onUploadImage: (file: File) => void;
  uploading: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadImage(file);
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
          {uploading ? "Uploading…" : section.url ? "Replace photo" : "Choose a photo"}
        </button>
        {section.url && (
          <button
            type="button"
            onClick={() => onChange({ url: null })}
            className="h-11 rounded-full border border-line px-4 text-[14px] text-muted"
          >
            Remove
          </button>
        )}
      </div>

      <Field label="Shape">
        <div className="mt-1.5">
          <ChipRow
            columns={4}
            value={section.aspect}
            onChange={(aspect) => onChange({ aspect })}
            options={[
              { value: "wide" as const, label: "Wide" },
              { value: "square" as const, label: "Square" },
              { value: "portrait" as const, label: "Portrait" },
              { value: "tall" as const, label: "Tall" },
            ]}
          />
        </div>
      </Field>

      <Toggle
        label="Edge to edge"
        hint="Off insets the photo into the page margin."
        checked={section.fullBleed}
        onChange={(fullBleed) => onChange({ fullBleed })}
      />

      <Field label="Caption">
        <input
          className={inputClass}
          maxLength={160}
          defaultValue={section.caption ?? ""}
          placeholder="Optional"
          onChange={(e) => onChange({ caption: e.target.value.trim() || null })}
        />
      </Field>
    </>
  );
}

function replaceAt<T>(items: T[], index: number, next: T): T[] {
  return items.map((item, i) => (i === index ? next : item));
}

function swap<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
