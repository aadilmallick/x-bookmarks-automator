"use client";

import { Merge, Plus, X } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/feedback";
import { Input, Label } from "@/components/ui/input";
import { Badge, Dot } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Tag } from "@/lib/types";

const SWATCHES = ["#0ea5e9", "#6366f1", "#10b981", "#f59e0b", "#ef4444", "#a855f7", "#64748b"];

export function TagManager({
  tags,
  activeTagId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onMerge,
}: {
  tags: Tag[];
  activeTagId: string | null;
  onSelect: (tagId: string | null) => void;
  onCreate: (input: { name: string; color: string }) => Promise<void>;
  onRename: (id: string, patch: { name?: string; color?: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onMerge: (sourceTagIds: string[], targetTagId: string) => Promise<void>;
}) {
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Tag | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState(SWATCHES[0] ?? "#0ea5e9");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submitNew() {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      await onCreate({ name, color: SWATCHES[0] ?? "#0ea5e9" });
      setNewName("");
    } finally {
      setCreating(false);
    }
  }

  function openEdit(tag: Tag) {
    setEditing(tag);
    setEditName(tag.name);
    setEditColor(tag.color);
  }

  async function submitEdit() {
    if (!editing || !editName.trim()) return;
    setBusy(true);
    try {
      await onRename(editing.id, { name: editName.trim(), color: editColor });
      setEditing(null);
    } finally {
      setBusy(false);
    }
  }

  async function submitMerge() {
    if (mergeIds.length < 2) return;
    const [target, ...sources] = mergeIds;
    if (!target) return;
    setBusy(true);
    try {
      await onMerge(sources, target);
      setMergeOpen(false);
      setMergeIds([]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="tags-heading">
      <div className="flex items-center justify-between px-3 pb-1.5">
        <h2
          id="tags-heading"
          className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]"
        >
          Tags
        </h2>
        <button
          type="button"
          onClick={() => setMergeOpen(true)}
          disabled={tags.length < 2}
          aria-label="Merge tags"
          title="Merge duplicate tags"
          className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--foreground)] disabled:opacity-40"
        >
          <Merge className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <ul className="space-y-0.5 px-1.5">
        {tags.map((tag) => {
          const active = activeTagId === tag.id;
          return (
            <li key={tag.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelect(active ? null : tag.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs transition-colors",
                  active
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "text-[var(--foreground)] hover:bg-[var(--surface-alt)]",
                )}
              >
                <Dot color={tag.color} />
                <span className="truncate">{tag.name}</span>
              </button>
              <button
                type="button"
                onClick={() => openEdit(tag)}
                aria-label={`Edit tag ${tag.name}`}
                className="rounded p-0.5 text-[var(--muted)] opacity-0 transition-opacity hover:text-[var(--foreground)] group-hover:opacity-100 focus-visible:opacity-100"
              >
                <span className="text-[10px]">edit</span>
              </button>
              <button
                type="button"
                onClick={() => void onDelete(tag.id)}
                aria-label={`Delete tag ${tag.name}`}
                className="rounded p-0.5 text-[var(--muted)] opacity-0 transition-opacity hover:text-[var(--danger)] group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      <form
        className="mt-1.5 flex items-center gap-1 px-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submitNew();
        }}
      >
        <Input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="New tag"
          aria-label="New tag name"
          maxLength={40}
          className="h-7 text-xs"
        />
        <Button
          type="submit"
          size="icon-sm"
          variant="secondary"
          loading={creating}
          disabled={!newName.trim()}
          aria-label="Create tag"
        >
          <Plus className="h-3 w-3" aria-hidden />
        </Button>
      </form>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title="Edit tag"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={submitEdit} disabled={!editName.trim()}>
              Save tag
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="tag-name">Name</Label>
            <Input
              id="tag-name"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              maxLength={40}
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
                  onClick={() => setEditColor(swatch)}
                  aria-label={`Use color ${swatch}`}
                  aria-pressed={editColor === swatch}
                  className={cn(
                    "h-6 w-6 rounded-full border-2",
                    editColor === swatch ? "border-[var(--foreground)]" : "border-transparent",
                  )}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge tags"
        description="The first selected tag is kept; the rest are merged into it and deleted."
        footer={
          <>
            <Button variant="ghost" onClick={() => setMergeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={mergeIds.length < 2}
              onClick={submitMerge}
            >
              Merge {mergeIds.length > 1 ? `${mergeIds.length} tags` : ""}
            </Button>
          </>
        }
      >
        <ul className="space-y-1">
          {tags.map((tag) => {
            const order = mergeIds.indexOf(tag.id);
            return (
              <li key={tag.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--surface-alt)]">
                  <Checkbox
                    checked={order >= 0}
                    onChange={() =>
                      setMergeIds((current) =>
                        current.includes(tag.id)
                          ? current.filter((id) => id !== tag.id)
                          : [...current, tag.id],
                      )
                    }
                  />
                  <Dot color={tag.color} />
                  <span className="flex-1">{tag.name}</span>
                  {order === 0 ? <Badge tone="brand">keep</Badge> : null}
                </label>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </section>
  );
}
