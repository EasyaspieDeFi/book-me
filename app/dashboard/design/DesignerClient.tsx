"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BlocksPanel } from "./BlocksPanel";
import { HeaderPanel, LookPanel } from "./LookPanel";
import { saveDesign } from "./actions";
import { PublicPageView, type PublicPageData } from "@/components/page/PublicPageView";
import {
  serializeContent,
  updateSection,
  type Header,
  type PageContent,
  type Section,
} from "@/lib/page/content";
import type { Theme } from "@/lib/page/theme";

/**
 * The page editor.
 *
 * Three decisions carry it:
 *
 *  - **The preview is the page.** It renders PublicPageView against draft
 *    state, so what an artist sees while tapping a colour is the component
 *    their clients will load, not a rendering of it.
 *  - **No save button.** Changes go to the server on a debounce. A save button
 *    is a way to lose twenty minutes of work by closing a tab, and this
 *    audience edits on a phone between clients.
 *  - **Preview stays on screen.** It is sticky above the controls on a phone
 *    and beside them on a desktop; the whole appeal of this is watching the
 *    page change as you touch things.
 */

const AUTOSAVE_MS = 700;

type Tab = "look" | "blocks" | "top";

const TABS: { id: Tab; label: string }[] = [
  { id: "look", label: "Look" },
  { id: "blocks", label: "Blocks" },
  { id: "top", label: "Words" },
];

type SaveState = "idle" | "saving" | "saved" | "error";

export function DesignerClient({
  initial,
  isPublished,
}: {
  initial: PublicPageData;
  isPublished: boolean;
}) {
  const [content, setContent] = useState<PageContent>(initial.content);
  const [displayName, setDisplayName] = useState(initial.page.displayName);
  const [bio, setBio] = useState(initial.page.bio ?? "");
  const [tab, setTab] = useState<Tab>("look");
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // What the server already has. Compared against rather than using a
  // "have we mounted yet" flag: React runs effects twice in development, and a
  // flag would post the unchanged page back on load — which shows a spurious
  // "Saved" and burns a write on every visit.
  const saved = useRef(
    payload(initial.content, initial.page.displayName, initial.page.bio ?? "")
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const next = payload(content, displayName, bio);
    if (next === saved.current) return;

    setState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const result = await saveDesign({
          content: serializeContent(content),
          displayName,
          bio,
        });
        if (result.ok) {
          saved.current = next;
          setState("saved");
          setError(null);
        } else {
          setState("error");
          setError(result.error);
        }
      } catch {
        // A dropped connection or a draft that fails validation must surface as
        // "not saved" and leave the next edit free to retry. Left unhandled,
        // this rejection would strand the badge on "Saving…" forever and every
        // subsequent change would go nowhere.
        setState("error");
        setError("Couldn't save that just now — your next change will try again.");
      }
    }, AUTOSAVE_MS);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [content, displayName, bio]);

  const patchTheme = useCallback((patch: Partial<Theme>) => {
    setContent((prev) => ({ ...prev, theme: { ...prev.theme, ...patch } }));
  }, []);

  const patchHeader = useCallback((patch: Partial<Header>) => {
    setContent((prev) => ({ ...prev, header: { ...prev.header, ...patch } }));
  }, []);

  const setSections = useCallback((sections: Section[]) => {
    setContent((prev) => ({ ...prev, sections }));
  }, []);

  /** Uploads and hands back the stored URL. Where that URL then goes is the
   *  caller's business — cover, background, wordmark and block photos all land
   *  in different corners of the draft. */
  const putFile = useCallback(async (file: File, target: string): Promise<string | null> => {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("target", target);
      const res = await fetch("/api/media/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) throw new Error(json.error ?? "Upload failed.");
      return json.url as string;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      return null;
    } finally {
      setUploading(false);
    }
  }, []);

  const upload = useCallback(
    async (file: File, target: "cover" | "background" | "logo") => {
      const url = await putFile(file, target);
      if (!url) return;

      if (target === "cover") patchHeader({ coverUrl: url });
      else if (target === "logo") patchHeader({ logoUrl: url });
      else patchTheme({ backgroundImage: url });
    },
    [patchHeader, patchTheme, putFile]
  );

  const uploadBlockImage = useCallback(
    async (file: File, sectionId: string) => {
      const url = await putFile(file, "block");
      if (!url) return;
      // Read from the live draft rather than closing over `content`: an artist
      // can carry on editing while a photo uploads, and a stale copy here would
      // silently undo whatever they typed in the meantime.
      setContent((prev) => ({
        ...prev,
        sections: updateSection(prev.sections, sectionId, { url } as Partial<Section>),
      }));
    },
    [putFile]
  );

  const previewData: PublicPageData = {
    ...initial,
    page: { ...initial.page, displayName, bio: bio.trim() || null },
    content,
  };

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_420px]">
      {/* Preview. Sticky on a phone, a fixed column on a desktop. */}
      <div className="sticky top-0 z-20 border-b border-line bg-canvas lg:order-2 lg:h-dvh lg:border-b-0 lg:border-l">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <SaveBadge state={state} />
          <div className="flex items-center gap-3">
            {!isPublished && (
              <Link
                href="/dashboard/settings"
                className="text-[12px] text-warn underline underline-offset-4"
              >
                Hidden
              </Link>
            )}
            <Link
              href={`/@${initial.page.slug}`}
              target="_blank"
              className="text-[12px] text-muted underline underline-offset-4"
            >
              Open live
            </Link>
          </div>
        </div>

        <div className="mx-auto h-[44vh] w-full max-w-[420px] overflow-y-auto overscroll-contain px-3 pb-3 lg:h-[calc(100dvh-52px)]">
          <div
            className="min-h-full overflow-hidden rounded-[26px] border border-line shadow-lift"
            // Taps inside the preview must not navigate the editor away. Capture
            // rather than pointer-events:none, which would also kill scrolling.
            onClickCapture={(e) => e.preventDefault()}
          >
            <PublicPageView data={previewData} chrome={false} />
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="lg:order-1 lg:overflow-y-auto">
        {/* Not sticky on a phone: the preview above already owns the top of the
            viewport, and a second sticky strip would sit underneath it. */}
        <div className="flex gap-1 border-b border-line bg-canvas px-3 py-2 lg:sticky lg:top-0 lg:z-10">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={`h-10 flex-1 rounded-full text-[14px] font-medium transition-colors duration-150 ${
                tab === t.id ? "bg-accent text-accent-ink" : "text-muted active:bg-surface"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <p className="border-b border-line px-5 py-3 text-[13px] text-bad">{error}</p>
        )}

        {tab === "look" && (
          <LookPanel
            theme={content.theme}
            onChange={patchTheme}
            onUpload={upload}
            uploading={uploading}
          />
        )}

        {tab === "blocks" && (
          <BlocksPanel
            sections={content.sections}
            onChange={setSections}
            onUploadImage={uploadBlockImage}
            uploading={uploading}
          />
        )}

        {tab === "top" && (
          <HeaderPanel
            header={content.header}
            displayName={displayName}
            bio={bio}
            onChange={patchHeader}
            onIdentityChange={(patch) => {
              if (patch.displayName !== undefined) setDisplayName(patch.displayName);
              if (patch.bio !== undefined) setBio(patch.bio);
            }}
            onUpload={upload}
            uploading={uploading}
          />
        )}

        <div className="border-t border-line px-5 py-6">
          <p className="text-[12.5px] leading-relaxed text-faint">
            Photos, services, hours and days off live in{" "}
            <Link href="/dashboard/settings" className="text-muted underline underline-offset-4">
              Settings
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

/** A stable string for "is this different from what the server has". */
function payload(content: PageContent, displayName: string, bio: string): string {
  return JSON.stringify([content, displayName, bio]);
}

function SaveBadge({ state }: { state: SaveState }) {
  const text =
    state === "saving"
      ? "Saving…"
      : state === "saved"
        ? "Saved"
        : state === "error"
          ? "Not saved"
          : "All changes save themselves";

  return (
    <span
      className={`text-[12px] ${
        state === "error" ? "text-bad" : state === "saved" ? "text-good" : "text-faint"
      }`}
    >
      {text}
    </span>
  );
}
