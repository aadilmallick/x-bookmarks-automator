"use client";

import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  Mail,
  MailOpen,
  Tag as TagIcon,
} from "lucide-react";
import { MediaThumb } from "@/components/media-thumb";
import { Avatar } from "@/components/ui/avatar";
import { Badge, Dot } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/feedback";
import { EISENHOWER_LABELS, type BookmarkWithRelations, type Folder, type Tag } from "@/lib/types";
import { cn, domainLabel, hostnameOf, truncate } from "@/lib/utils";

export interface BookmarkCardProps {
  bookmark: BookmarkWithRelations;
  folders: Folder[];
  allTags: Tag[];
  selected: boolean;
  focused: boolean;
  onToggleSelect: () => void;
  onFocus: () => void;
  onOpen: () => void;
  onPatch: (patch: {
    folderId?: string | null;
    isRead?: boolean;
    isArchived?: boolean;
  }) => void;
  onToggleTag: (tagId: string) => void;
}

export function BookmarkCard({
  bookmark,
  folders,
  allTags,
  selected,
  focused,
  onToggleSelect,
  onFocus,
  onOpen,
  onPatch,
  onToggleTag,
}: BookmarkCardProps) {
  const tweetUrl = `https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`;
  const selectedTagIds = new Set(bookmark.tags.map((tag) => tag.id));

  return (
    <article
      id={`bookmark-${bookmark.id}`}
      data-bookmark-card
      tabIndex={focused ? 0 : -1}
      onFocus={onFocus}
      aria-label={`Bookmark by @${bookmark.author_handle}`}
      className={cn(
        "group relative flex flex-col gap-2.5 rounded-lg border bg-[var(--surface)] p-3.5 transition-colors",
        focused ? "border-[var(--brand)] ring-1 ring-[var(--brand)]/30" : "hover:border-[var(--muted)]/40",
        selected && "bg-[var(--brand-soft)]/40",
      )}
    >
      <div className="flex items-start gap-2.5">
        <Checkbox
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select bookmark by @${bookmark.author_handle}`}
          className="mt-1"
        />

        <Avatar src={bookmark.author_avatar} name={bookmark.author_handle} size={32} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
            <a
              href={tweetUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="font-semibold tracking-tight hover:underline"
            >
              {bookmark.author_name ?? `@${bookmark.author_handle}`}
            </a>
            <span className="text-[var(--muted)]">@{bookmark.author_handle}</span>
            {bookmark.connection ? (
              <Badge tone="neutral" className="ml-0.5">
                @{bookmark.connection.x_username}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--foreground)]">
            {truncate(bookmark.full_text, 420)}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpen}
          aria-label="Open bookmark details"
          className="rounded p-1 text-[var(--muted)] opacity-0 transition-opacity hover:text-[var(--foreground)] group-hover:opacity-100 focus-visible:opacity-100"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      {bookmark.ai_summary ? (
        <p className="ml-[26px] border-l-2 border-[var(--brand)]/40 pl-2.5 text-[12px] italic leading-relaxed text-[var(--muted)]">
          {bookmark.ai_summary}
        </p>
      ) : null}

      {bookmark.media_items.length > 0 ? (
        <div className="ml-[26px] grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {bookmark.media_items.slice(0, 3).map((item, index) => (
            <MediaThumb key={`${bookmark.id}-${item.mediaKey ?? index}`} item={item} />
          ))}
        </div>
      ) : null}

      {bookmark.external_urls.length > 0 ? (
        <ul className="ml-[26px] flex flex-wrap gap-1">
          {bookmark.external_urls.slice(0, 3).map((link) => {
            const host = link.host ?? hostnameOf(link.url) ?? "link";
            return (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex max-w-[240px] items-center gap-1 rounded-full border bg-[var(--surface-alt)] px-2 py-0.5 text-[11px] text-[var(--muted)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                >
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden />
                  <span className="truncate">{domainLabel(host)}</span>
                  <span className="max-w-[120px] truncate opacity-70">{host}</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="ml-[26px] flex flex-wrap items-center gap-1.5">
        <label className="sr-only" htmlFor={`folder-${bookmark.id}`}>
          Folder
        </label>
        <select
          id={`folder-${bookmark.id}`}
          value={bookmark.folder_id ?? ""}
          onChange={(event) => onPatch({ folderId: event.target.value || null })}
          className="h-6 max-w-[160px] rounded border bg-[var(--surface)] px-1 text-[11px] text-[var(--foreground)]"
        >
          <option value="">Inbox</option>
          {folders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </select>

        <details className="relative">
          <summary className="flex h-6 cursor-pointer list-none items-center gap-1 rounded border bg-[var(--surface)] px-2 text-[11px] text-[var(--muted)] hover:text-[var(--foreground)]">
            <TagIcon className="h-3 w-3" aria-hidden />
            Tags{bookmark.tags.length > 0 ? ` (${bookmark.tags.length})` : ""}
          </summary>
          <div className="absolute bottom-7 z-20 max-h-56 w-52 overflow-y-auto rounded-md border bg-[var(--surface)] p-1.5 shadow-xl">
            {allTags.length === 0 ? (
              <p className="px-1.5 py-1 text-[11px] text-[var(--muted)]">No tags yet.</p>
            ) : (
              allTags.map((tag) => (
                <label
                  key={tag.id}
                  className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-[11px] hover:bg-[var(--surface-alt)]"
                >
                  <input
                    type="checkbox"
                    checked={selectedTagIds.has(tag.id)}
                    onChange={() => onToggleTag(tag.id)}
                    className="h-3 w-3 accent-[var(--brand)]"
                  />
                  <Dot color={tag.color} />
                  <span className="truncate">{tag.name}</span>
                </label>
              ))
            )}
          </div>
        </details>

        {bookmark.tags.slice(0, 4).map((tag) => (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 rounded-full border bg-[var(--surface-alt)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]"
          >
            <Dot color={tag.color} />
            {tag.name}
          </span>
        ))}

        {bookmark.eisenhower_quadrant ? (
          <Badge tone="brand">{EISENHOWER_LABELS[bookmark.eisenhower_quadrant]}</Badge>
        ) : null}

        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onPatch({ isRead: !bookmark.is_read })}
            aria-label={bookmark.is_read ? "Mark unread" : "Mark read"}
            aria-pressed={bookmark.is_read}
            className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            {bookmark.is_read ? (
              <MailOpen className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Mail className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={() => onPatch({ isArchived: !bookmark.is_archived })}
            aria-label={bookmark.is_archived ? "Restore from archive" : "Archive bookmark"}
            className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            {bookmark.is_archived ? (
              <ArchiveRestore className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Archive className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
          <a
            href={tweetUrl}
            target="_blank"
            rel="noreferrer noopener"
            aria-label="Open on X"
            className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </article>
  );
}
