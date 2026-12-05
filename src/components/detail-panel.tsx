"use client";

import { ExternalLink, X } from "lucide-react";
import { MediaThumb } from "@/components/media-thumb";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import {
  EISENHOWER_LABELS,
  type BookmarkWithRelations,
  type EisenhowerQuadrant,
  type Folder,
} from "@/lib/types";
import { formatDate, hostnameOf } from "@/lib/utils";

const QUADRANTS = Object.keys(EISENHOWER_LABELS) as EisenhowerQuadrant[];

export function DetailPanel({
  bookmark,
  folders,
  onClose,
  onPatch,
}: {
  bookmark: BookmarkWithRelations;
  folders: Folder[];
  onClose: () => void;
  onPatch: (patch: {
    folderId?: string | null;
    quadrant?: EisenhowerQuadrant | null;
    isRead?: boolean;
    isArchived?: boolean;
  }) => void;
}) {
  const tweetUrl = `https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`;

  return (
    <aside
      aria-label="Bookmark details"
      className="flex h-full w-full flex-col overflow-y-auto border-l bg-[var(--surface)]"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Details
        </h2>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close details">
          <X className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>

      <div className="space-y-4 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <Avatar src={bookmark.author_avatar} name={bookmark.author_handle} size={36} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {bookmark.author_name ?? `@${bookmark.author_handle}`}
            </p>
            <p className="truncate text-[11px] text-[var(--muted)]">
              @{bookmark.author_handle} · {formatDate(bookmark.tweet_created_at ?? bookmark.created_at)}
            </p>
          </div>
        </div>

        <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{bookmark.full_text}</p>

        {bookmark.ai_summary ? (
          <div className="rounded-md border-l-2 border-[var(--brand)] bg-[var(--brand-soft)]/50 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--brand)]">
              AI summary
            </p>
            <p className="mt-1 text-xs leading-relaxed">{bookmark.ai_summary}</p>
          </div>
        ) : null}

        {bookmark.media_items.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5">
            {bookmark.media_items.map((item, index) => (
              <MediaThumb key={item.mediaKey ?? index} item={item} />
            ))}
          </div>
        ) : null}

        {bookmark.external_urls.length > 0 ? (
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Links
            </p>
            <ul className="space-y-1">
              {bookmark.external_urls.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="flex items-center gap-1.5 rounded border bg-[var(--surface-alt)] px-2 py-1.5 text-[11px] hover:border-[var(--brand)]"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0 text-[var(--muted)]" aria-hidden />
                    <span className="truncate">{link.title ?? hostnameOf(link.url) ?? link.url}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {bookmark.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {bookmark.tags.map((tag) => (
              <Badge key={tag.id} tone="neutral">
                {tag.name}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 border-t pt-3">
          <div>
            <label
              htmlFor="detail-folder"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]"
            >
              Folder
            </label>
            <Select
              id="detail-folder"
              className="h-8 w-full"
              value={bookmark.folder_id ?? ""}
              onChange={(event) => onPatch({ folderId: event.target.value || null })}
            >
              <option value="">Inbox</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label
              htmlFor="detail-quadrant"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]"
            >
              Quadrant
            </label>
            <Select
              id="detail-quadrant"
              className="h-8 w-full"
              value={bookmark.eisenhower_quadrant ?? ""}
              onChange={(event) =>
                onPatch({
                  quadrant: (event.target.value || null) as EisenhowerQuadrant | null,
                })
              }
            >
              <option value="">Unset</option>
              {QUADRANTS.map((quadrant) => (
                <option key={quadrant} value={quadrant}>
                  {EISENHOWER_LABELS[quadrant]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => onPatch({ isRead: !bookmark.is_read })}>
            {bookmark.is_read ? "Mark unread" : "Mark read"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onPatch({ isArchived: !bookmark.is_archived })}>
            {bookmark.is_archived ? "Restore" : "Archive"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              window.open(tweetUrl, "_blank", "noopener");
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            Open on X
          </Button>
        </div>
      </div>
    </aside>
  );
}
