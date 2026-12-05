"use client";

import { FileDown, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/feedback";

export function BriefPanel({
  title,
  body,
  loading,
  saving,
  onTitleChange,
  onSave,
  onClose,
}: {
  title: string;
  body: string;
  loading: boolean;
  saving: boolean;
  onTitleChange: (title: string) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  return (
    <aside
      aria-label="AI brief"
      className="flex h-full w-full flex-col border-l bg-[var(--surface)]"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
            Brief
          </h2>
          {loading ? <Spinner /> : null}
        </div>
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close brief">
          <X className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>

      <div className="space-y-2 border-b px-4 py-3">
        <label htmlFor="brief-title" className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          Title
        </label>
        <Input
          id="brief-title"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          className="h-8 text-xs"
          maxLength={120}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {body ? (
          <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-[var(--foreground)]">
            {body}
          </pre>
        ) : (
          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Drafting from your saved posts…
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t px-4 py-3">
        <p className="text-[10px] text-[var(--muted)]">Saved to Docs as Markdown.</p>
        <Button
          size="sm"
          variant="primary"
          loading={saving}
          disabled={loading || !body.trim() || !title.trim()}
          onClick={onSave}
        >
          <FileDown className="h-3.5 w-3.5" aria-hidden />
          Save to docs
        </Button>
      </div>
    </aside>
  );
}
