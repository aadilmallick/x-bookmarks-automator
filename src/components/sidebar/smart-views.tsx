"use client";

import {
  Archive,
  FileText,
  Grid2x2,
  Inbox,
  Layers,
  Link2,
  MailOpen,
} from "lucide-react";
import { SMART_VIEWS, type ViewKey } from "@/components/lib/views";
import { cn } from "@/lib/utils";

const ICONS: Record<ViewKey, typeof Inbox> = {
  inbox: Inbox,
  unread: MailOpen,
  links: Link2,
  matrix: Grid2x2,
  briefs: FileText,
  archived: Archive,
  all: Layers,
};

export function SmartViews({
  activeView,
  onSelect,
  counts,
}: {
  activeView: ViewKey;
  onSelect: (view: ViewKey) => void;
  counts: Partial<Record<ViewKey, number>>;
}) {
  return (
    <section aria-labelledby="views-heading">
      <h2
        id="views-heading"
        className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]"
      >
        Views
      </h2>
      <ul className="space-y-0.5 px-1.5">
        {SMART_VIEWS.map((view) => {
          const Icon = ICONS[view.key];
          const active = activeView === view.key;
          return (
            <li key={view.key}>
              <button
                type="button"
                onClick={() => onSelect(view.key)}
                aria-current={active ? "true" : undefined}
                title={view.hint}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors",
                  active
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "text-[var(--foreground)] hover:bg-[var(--surface-alt)]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate">{view.label}</span>
                {typeof counts[view.key] === "number" ? (
                  <span className="text-[10px] tabular-nums text-[var(--muted)]">
                    {counts[view.key]}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
