"use client";

import { Archive, FileText, FolderInput, ListTree, Tag, Tags, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { Folder, Tag as TagModel } from "@/lib/types";
import { cn } from "@/lib/utils";

export type ExportFormat = "md" | "json" | "csv";

export function BulkActionBar({
  count,
  folders,
  tags,
  onClear,
  onOrganize,
  onAutoTag,
  onMove,
  onAddTag,
  onRemoveTag,
  onBrief,
  onExport,
  onArchive,
}: {
  count: number;
  folders: Folder[];
  tags: TagModel[];
  onClear: () => void;
  /** Durable background job: folders + curriculum order. */
  onOrganize: () => void;
  /** Durable background job: tag vocabulary + per-bookmark tags. */
  onAutoTag: () => void;
  onMove: (folderId: string | null) => void;
  onAddTag: (tagId: string) => void;
  onRemoveTag: (tagId: string) => void;
  onBrief: () => void;
  onExport: (format: ExportFormat) => void;
  onArchive: () => void;
}) {
  const [menu, setMenu] = useState<"none" | "move" | "tag">("none");

  if (count === 0) return null;

  return (
    <div
      className={cn(
        "pointer-events-auto fixed inset-x-0 bottom-4 z-30 mx-auto flex w-[min(94vw,54rem)] flex-wrap items-center gap-2",
        "rounded-xl border bg-[var(--surface)] px-3 py-2 shadow-2xl",
      )}
      role="toolbar"
      aria-label={`${count} bookmarks selected`}
    >
      <span className="rounded-md bg-[var(--brand-soft)] px-2 py-1 text-xs font-medium text-[var(--brand)]">
        {count} selected
      </span>

      <Button size="sm" variant="primary" onClick={onOrganize} title="Runs in the background">
        <ListTree className="h-3.5 w-3.5" aria-hidden />
        Organize
      </Button>

      <Button size="sm" variant="secondary" onClick={onAutoTag} title="Runs in the background">
        <Tags className="h-3.5 w-3.5" aria-hidden />
        Auto-tag
      </Button>

      <div className="relative">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setMenu(menu === "move" ? "none" : "move")}
          aria-expanded={menu === "move"}
        >
          <FolderInput className="h-3.5 w-3.5" aria-hidden />
          Move
        </Button>
        {menu === "move" ? (
          <div className="absolute bottom-9 left-0 z-40 w-56 rounded-md border bg-[var(--surface)] p-1.5 shadow-xl">
            <button
              type="button"
              className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--surface-alt)]"
              onClick={() => {
                onMove(null);
                setMenu("none");
              }}
            >
              Inbox (unfiled)
            </button>
            <div className="my-1 border-t" />
            <div className="max-h-56 overflow-y-auto">
              {folders.length === 0 ? (
                <p className="px-2 py-1 text-[11px] text-[var(--muted)]">No folders yet.</p>
              ) : (
                folders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    className="flex w-full items-center gap-1.5 rounded px-2 py-1.5 text-left text-xs hover:bg-[var(--surface-alt)]"
                    onClick={() => {
                      onMove(folder.id);
                      setMenu("none");
                    }}
                  >
                    <span
                      aria-hidden
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: folder.color }}
                    />
                    <span className="truncate">{folder.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="relative">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setMenu(menu === "tag" ? "none" : "tag")}
          aria-expanded={menu === "tag"}
        >
          <Tag className="h-3.5 w-3.5" aria-hidden />
          Tags
        </Button>
        {menu === "tag" ? (
          <div className="absolute bottom-9 left-0 z-40 w-60 rounded-md border bg-[var(--surface)] p-1.5 shadow-xl">
            {tags.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-[var(--muted)]">No tags yet.</p>
            ) : (
              tags.map((tag) => (
                <div key={tag.id} className="flex items-center gap-1 rounded px-1 py-0.5">
                  <span
                    aria-hidden
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: tag.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-xs">{tag.name}</span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Add tag ${tag.name}`}
                    onClick={() => onAddTag(tag.id)}
                  >
                    +
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove tag ${tag.name}`}
                    onClick={() => onRemoveTag(tag.id)}
                  >
                    −
                  </Button>
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>

      <Button size="sm" variant="secondary" onClick={onBrief}>
        <FileText className="h-3.5 w-3.5" aria-hidden />
        Brief
      </Button>

      <label className="sr-only" htmlFor="bulk-export">
        Export format
      </label>
      <Select
        id="bulk-export"
        defaultValue=""
        onChange={(event) => {
          const value = event.target.value as ExportFormat | "";
          if (value) onExport(value);
          event.currentTarget.value = "";
        }}
      >
        <option value="" disabled>
          Export…
        </option>
        <option value="md">Markdown</option>
        <option value="json">JSON</option>
        <option value="csv">CSV</option>
      </Select>

      <Button size="sm" variant="secondary" onClick={onArchive}>
        <Archive className="h-3.5 w-3.5" aria-hidden />
        Archive
      </Button>

      <Button size="icon" variant="ghost" onClick={onClear} aria-label="Clear selection">
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}
