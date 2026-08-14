"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { removePortfolioItem, reorderPortfolio } from "./actions";

export type PortfolioItemRow = { id: string; imageUrl: string };

type Upload = { id: string; name: string; status: "uploading" | "error"; error?: string };

/**
 * Portfolio management: add, remove, reorder.
 *
 * Uploads go one file at a time rather than in one request — a client picking
 * eight photos on 4G wants the first ones to land and show progress, not a
 * single request that either delivers everything or nothing.
 */
export function PortfolioEditor({
  items,
  avatarUrl,
  durable,
}: {
  items: PortfolioItemRow[];
  avatarUrl: string | null;
  durable: boolean;
}) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [linkUrl, setLinkUrl] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const avatarInput = useRef<HTMLInputElement>(null);

  async function addFromLink() {
    const url = linkUrl.trim();
    if (!url || linkBusy) return;

    setError(null);
    setLinkBusy(true);
    try {
      const res = await fetch("/api/media/from-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't add that link.");
      setLinkUrl("");
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that link.");
    } finally {
      setLinkBusy(false);
    }
  }

  async function upload(files: FileList, target: "portfolio" | "avatar") {
    setError(null);
    for (const file of Array.from(files)) {
      const id = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((prev) => [...prev, { id, name: file.name, status: "uploading" }]);

      const body = new FormData();
      body.append("file", file);
      body.append("target", target);

      try {
        const res = await fetch("/api/media/upload", { method: "POST", body });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "Upload failed.");
        setUploads((prev) => prev.filter((u) => u.id !== id));
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id
              ? { ...u, status: "error", error: err instanceof Error ? err.message : "Failed" }
              : u
          )
        );
      }
    }
    // Pull the new rows from the server rather than guessing at local state.
    startTransition(() => {
      window.location.reload();
    });
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...items];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    startTransition(async () => {
      const result = await reorderPortfolio(next.map((i) => i.id));
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="mt-4">
      {!durable && (
        <p className="rounded-xl border border-amber-400/30 px-4 py-3 text-[12.5px] leading-relaxed text-amber-400">
          Photos are being saved to this server&rsquo;s disk and will be lost on the next deploy.
          Set the R2 environment variables before real use.
        </p>
      )}

      {/* Avatar */}
      <div className="mt-4 flex items-center gap-4">
        {avatarUrl ? (
          <Image
            src={avatarUrl}
            alt=""
            width={56}
            height={56}
            className="size-14 rounded-full object-cover"
            unoptimized
          />
        ) : (
          <div className="flex size-14 items-center justify-center rounded-full bg-surface text-[12px] text-faint">
            None
          </div>
        )}
        <div>
          <button
            type="button"
            onClick={() => avatarInput.current?.click()}
            className="text-[13.5px] text-ink underline underline-offset-4"
          >
            {avatarUrl ? "Change photo" : "Add a profile photo"}
          </button>
          <input
            ref={avatarInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => e.target.files?.length && upload(e.target.files, "avatar")}
          />
        </div>
      </div>

      {/* Grid */}
      {items.length > 0 && (
        <div className="mt-6 grid grid-cols-3 gap-1.5">
          {items.map((item, index) => (
            <div key={item.id} className="relative aspect-square overflow-hidden rounded-lg bg-surface">
              <Image
                src={item.imageUrl}
                alt=""
                fill
                sizes="(max-width: 448px) 33vw, 149px"
                className="object-cover"
                unoptimized
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-canvas/75 px-1.5 py-1">
                <button
                  type="button"
                  disabled={index === 0 || pending}
                  onClick={() => move(index, -1)}
                  aria-label="Move earlier"
                  className="px-1.5 text-[13px] disabled:opacity-25"
                >
                  ←
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await removePortfolioItem(item.id);
                      if (!result.ok) setError(result.error);
                    })
                  }
                  aria-label="Remove photo"
                  className="px-1.5 text-[12px] text-red-400 disabled:opacity-40"
                >
                  Delete
                </button>
                <button
                  type="button"
                  disabled={index === items.length - 1 || pending}
                  onClick={() => move(index, 1)}
                  aria-label="Move later"
                  className="px-1.5 text-[13px] disabled:opacity-25"
                >
                  →
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {uploads.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {uploads.map((u) => (
            <li key={u.id} className="text-[12.5px]">
              <span className={u.status === "error" ? "text-red-400" : "text-muted"}>
                {u.status === "error" ? `${u.name} — ${u.error}` : `Uploading ${u.name}…`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="mt-3 text-[13px] text-red-400">{error}</p>}

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => e.target.files?.length && upload(e.target.files, "portfolio")}
      />
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        className="mt-4 h-11 w-full rounded-full border border-line text-[14px] font-medium"
      >
        Add photos
      </button>

      {/* Paste a link. Secondary to the file picker on purpose: there is no
          "copy image address" in the Instagram app, so getting a URL at all
          means a desktop browser, and almost everyone here is on a phone with
          the photos already in their camera roll. It earns its place for the
          cases the picker can't reach — an old website, a shared gallery, a
          photographer's proofs. */}
      <div className="mt-3 flex gap-2">
        <input
          type="url"
          inputMode="url"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addFromLink();
            }
          }}
          placeholder="Or paste a link to a photo"
          aria-label="Link to a photo"
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-transparent px-4 text-[14px] placeholder:text-faint"
        />
        <button
          type="button"
          onClick={addFromLink}
          disabled={!linkUrl.trim() || linkBusy}
          className="h-11 shrink-0 rounded-full border border-line px-5 text-[14px] font-medium disabled:opacity-40"
        >
          {linkBusy ? "Adding…" : "Add"}
        </button>
      </div>

      <p className="mt-3 text-[12px] leading-relaxed text-faint">
        Photos are resized and re-saved, which strips the location data your phone attaches to them.
        A pasted photo is copied to your page, so it keeps working if the original moves.
      </p>
    </div>
  );
}
