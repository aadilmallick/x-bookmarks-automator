"use client";

import { ChevronRight, Folder as FolderIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Dot } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Folder } from "@/lib/types";

const SWATCHES = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#a855f7", "#64748b"];

interface TreeRow {
  folder: Folder;
  depth: number;
}

/** Flatten parents-then-children so indentation is a simple render loop. */
function flattenFolders(folders: Folder[]): TreeRow[] {
  const byParent = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const key = folder.parent_id ?? null;
    const bucket = byParent.get(key) ?? [];
    bucket.push(folder);
    byParent.set(key, bucket);
  }
  for (const bucket of byParent.values()) {
    bucket.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }

  const rows: TreeRow[] = [];
  const seen = new Set<string>();

  function walk(parentId: string | null, depth: number) {
    for (const folder of byParent.get(parentId) ?? []) {
      if (seen.has(folder.id)) continue; // cycle guard
      seen.add(folder.id);
      rows.push({ folder, depth });
      walk(folder.id, depth + 1);
    }
  }

  walk(null, 0);
  // Orphans (parent deleted mid-flight) still need to render.
  for (const folder of folders) {
    if (!seen.has(folder.id)) rows.push({ folder, depth: 0 });
  }
  return rows;
}

export interface FolderTreeProps {
  folders: Folder[];
  activeFolderId: string | null;
  counts: Record<string, number>;
  onSelect: (folderId: string | null) => void;
  onCreate: (input: { name: string; color: string; aiDescription: string | null }) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { name?: string; color?: string; aiDescription?: string | null },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function FolderTree({
  folders,
  activeFolderId,
  counts,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
}: FolderTreeProps) {
  const rows = useMemo(() => flattenFolders(folders), [folders]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Folder | null>(null);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState(SWATCHES[0] ?? "#6366f1");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  function openCreate() {
    setName("");
    setColor(SWATCHES[0] ?? "#6366f1");
    setDescription("");
    setCreateOpen(true);
  }

  function openEdit(folder: Folder) {
    setName(folder.name);
    setColor(folder.color);
    setDescription(folder.ai_description ?? "");
    setEditing(folder);
  }

  async function submitCreate() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreate({
        name: name.trim(),
        color,
        aiDescription: description.trim() ? description.trim() : null,
      });
      setCreateOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit() {
    if (!editing || !name.trim()) return;
    setBusy(true);
    try {
      await onUpdate(editing.id, {
        name: name.trim(),
        color,
        aiDescription: description.trim() ? description.trim() : null,
      });
      setEditing(null);
    } finally {
      setBusy(false);
    }
  }

  async function submitDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await onDelete(deleting.id);
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="folders-heading">
      <div className="flex items-center justify-between px-3 pb-1.5">
        <h2
          id="folders-heading"
          className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]"
        >
          Folders
        </h2>
        <button
          type="button"
          onClick={openCreate}
          aria-label="Create folder"
          className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--foreground)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <ul className="space-y-0.5 px-1.5">
        {rows.length === 0 ? (
          <li className="px-2 py-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
            No folders yet. Create one, or let AI triage propose them.
          </li>
        ) : null}

        {rows.map(({ folder, depth }) => {
          const active = activeFolderId === folder.id;
          return (
            <li key={folder.id}>
              <div
                className={cn(
                  "group flex items-center gap-1 rounded-md py-1 pr-1 transition-colors",
                  active ? "bg-[var(--brand-soft)]" : "hover:bg-[var(--surface-alt)]",
                )}
                style={{ paddingLeft: 8 + depth * 12 }}
              >
                {depth > 0 ? (
                  <ChevronRight className="h-3 w-3 shrink-0 text-[var(--muted)]" aria-hidden />
                ) : null}
                <button
                  type="button"
                  onClick={() => onSelect(folder.id)}
                  aria-current={active ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px]"
                >
                  <Dot color={folder.color} />
                  <span
                    className={cn(
                      "truncate",
                      active ? "font-medium text-[var(--brand)]" : "text-[var(--foreground)]",
                    )}
                  >
                    {folder.name}
                  </span>
                  {counts[folder.id] !== undefined ? (
                    <span className="ml-auto pr-1 text-[10px] tabular-nums text-[var(--muted)]">
                      {counts[folder.id]}
                    </span>
                  ) : null}
                </button>
                <div className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => openEdit(folder)}
                    aria-label={`Edit ${folder.name}`}
                    className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--foreground)]"
                  >
                    <Pencil className="h-3 w-3" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(folder)}
                    aria-label={`Delete ${folder.name}`}
                    className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={createOpen || editing !== null}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
        title={editing ? "Edit folder" : "New folder"}
        description={
          editing
            ? "Rename, recolor, or refine the hint AI uses to match bookmarks here."
            : "Folders are how AI files new bookmarks. A clear description improves matching."
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => {
              setCreateOpen(false);
              setEditing(null);
            }}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={editing ? submitEdit : submitCreate}
              disabled={!name.trim()}
            >
              {editing ? "Save folder" : "Create folder"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="folder-name">Name</Label>
            <Input
              id="folder-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. AI research"
              maxLength={80}
              autoFocus
            />
          </div>
          <div>
            <Label>Color</Label>
            <div className="flex flex-wrap gap-1.5">
              {SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Use color ${swatch}`}
                  aria-pressed={color === swatch}
                  className={cn(
                    "h-6 w-6 rounded-full border-2 transition-transform",
                    color === swatch ? "scale-110 border-[var(--foreground)]" : "border-transparent",
                  )}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
          <div>
            <Label htmlFor="folder-description">AI hint (optional)</Label>
            <Textarea
              id="folder-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              maxLength={200}
              placeholder="Long-form AI papers, model releases, eval threads"
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete folder?"
        description="Bookmarks inside are kept and moved back to the Inbox. Subfolders are deleted too."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={submitDelete}>
              Delete folder
            </Button>
          </>
        }
      >
        <p className="flex items-center gap-2 text-sm">
          <FolderIcon className="h-4 w-4 text-[var(--muted)]" aria-hidden />
          {deleting?.name}
        </p>
      </Dialog>
    </section>
  );
}
