"use client";

import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MediaItem } from "@/lib/types";

/**
 * One media tile.
 *
 * Archived assets live in a private bucket, so the browser needs a short-lived
 * signed URL — resolved here, once per tile. Unarchived items start with the
 * original CDN URL, which is exactly the case that disappears when a tweet is
 * deleted.
 */
export function MediaThumb({ item, className }: { item: MediaItem; className?: string }) {
  const [url, setUrl] = useState<string | null>(() =>
    item.storagePath ? null : (item.previewUrl ?? item.url),
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!item.storagePath) return;
    let cancelled = false;

    fetch(`/api/media/url?path=${encodeURIComponent(item.storagePath)}`, {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => (response.ok ? ((await response.json()) as { url: string }) : null))
      .then((payload) => {
        if (cancelled) return;
        setUrl(payload?.url ?? item.previewUrl ?? item.url);
      })
      .catch(() => {
        if (!cancelled) setUrl(item.previewUrl ?? item.url);
      });

    return () => {
      cancelled = true;
    };
  }, [item.storagePath, item.previewUrl, item.url]);

  if (!url || failed) {
    return (
      <div
        className={cn(
          "flex aspect-video items-center justify-center rounded-md border bg-[var(--surface-alt)] text-[var(--muted)]",
          className,
        )}
        role="img"
        aria-label={item.altText ?? "Media unavailable"}
      >
        <ImageOff className="h-4 w-4" aria-hidden />
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(
        "group relative block overflow-hidden rounded-md border bg-[var(--surface-alt)]",
        className,
      )}
    >
      <span
        role="img"
        aria-label={item.altText ?? "Saved media"}
        onError={() => setFailed(true)}
        className="block aspect-video w-full bg-cover bg-center transition-transform duration-200 group-hover:scale-[1.02]"
        style={{ backgroundImage: `url("${url.replace(/"/g, "%22")}")` }}
      />
      {item.storagePath ? (
        <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 py-0.5 text-[9px] font-medium text-white">
          archived
        </span>
      ) : item.type === "video" || item.type === "animated_gif" ? (
        <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 py-0.5 text-[9px] font-medium text-white">
          video
        </span>
      ) : null}
    </a>
  );
}
