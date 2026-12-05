"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CreditCard,
  FileText,
  Folder as FolderIcon,
  Inbox,
  Layers,
  Link2,
  MailOpen,
  Search,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SMART_VIEWS, type ViewKey } from "@/components/lib/views";
import type { Folder } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  folders,
  query,
  onSearch,
  onSelectView,
  onSelectFolder,
  onSelectAllAccounts,
  onConnect,
  onBrief,
}: {
  open: boolean;
  onClose: () => void;
  folders: Folder[];
  query: string;
  onSearch: (query: string) => void;
  onSelectView: (view: ViewKey) => void;
  onSelectFolder: (folderId: string) => void;
  onSelectAllAccounts: () => void;
  onConnect: () => void;
  onBrief: () => void;
}) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  /** Reset the palette when it closes, so it always opens clean. */
  const close = useCallback(() => {
    setValue("");
    setCursor(0);
    onClose();
  }, [onClose]);

  const commands = useMemo<Command[]>(() => {
    const iconForView: Record<ViewKey, typeof Search> = {
      inbox: Inbox,
      unread: MailOpen,
      links: Link2,
      matrix: Layers,
      briefs: FileText,
      archived: Archive,
      all: Layers,
    };

    return [
      ...(value.trim()
        ? [
            {
              id: "search",
              label: `Search for “${value.trim()}”`,
              icon: Search,
              run: () => {
                onSearch(value.trim());
                close();
              },
            },
          ]
        : []),
      ...SMART_VIEWS.map((view) => ({
        id: `view-${view.key}`,
        label: view.label,
        hint: view.hint,
        icon: iconForView[view.key],
        run: () => {
          onSelectView(view.key);
          close();
        },
      })),
      {
        id: "account-all",
        label: "All accounts",
        hint: "Clear account filter",
        icon: Layers,
        run: () => {
          onSelectAllAccounts();
          close();
        },
      },
      ...folders.map((folder) => ({
        id: `folder-${folder.id}`,
        label: folder.name,
        hint: "Open folder",
        icon: FolderIcon,
        run: () => {
          onSelectFolder(folder.id);
          close();
        },
      })),
      {
        id: "connect",
        label: "Connect an X account",
        icon: Sparkles,
        run: () => {
          close();
          onConnect();
        },
      },
      {
        id: "brief",
        label: query ? "Brief the current results" : "Brief everything",
        hint: "Stream a Markdown brief",
        icon: FileText,
        run: () => {
          close();
          onBrief();
        },
      },
      {
        id: "billing",
        label: "Billing & plan",
        icon: CreditCard,
        run: () => {
          router.push("/billing");
        },
      },
    ];
  }, [
    value,
    folders,
    onSearch,
    onSelectView,
    onSelectFolder,
    onSelectAllAccounts,
    onConnect,
    onBrief,
    close,
    query,
    router,
  ]);

  const filtered = useMemo(() => {
    const needle = value.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter(
      (command) =>
        command.label.toLowerCase().includes(needle) ||
        command.hint?.toLowerCase().includes(needle),
    );
  }, [commands, value]);

  const activeIndex = Math.min(cursor, Math.max(filtered.length - 1, 0));

  useEffect(() => {
    const node = listRef.current?.children[activeIndex];
    if (node instanceof HTMLElement) node.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <Dialog open={open} onClose={close} title="Command palette" className="w-[min(94vw,40rem)]">
      <div className="space-y-2">
        <Input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Search bookmarks, jump to a folder, run an action…"
          aria-label="Command palette search"
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor((current) => Math.min(current + 1, filtered.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor((current) => Math.max(current - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              filtered[activeIndex]?.run();
            }
          }}
        />
        <ul ref={listRef} className="max-h-72 space-y-0.5 overflow-y-auto" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-2 py-6 text-center text-xs text-[var(--muted)]">No matches.</li>
          ) : null}
          {filtered.map((command, index) => (
            <li key={command.id}>
              <button
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseEnter={() => setCursor(index)}
                onClick={command.run}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px]",
                  index === activeIndex ? "bg-[var(--brand-soft)] text-[var(--brand)]" : "hover:bg-[var(--surface-alt)]",
                )}
              >
                <command.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="flex-1 truncate">{command.label}</span>
                {command.hint ? (
                  <span className="text-[10px] text-[var(--muted)]">{command.hint}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        <p className="border-t pt-2 text-[10px] text-[var(--muted)]">
          <kbd className="rounded border px-1">↑</kbd> <kbd className="rounded border px-1">↓</kbd> to
          navigate · <kbd className="rounded border px-1">↵</kbd> to run ·{" "}
          <kbd className="rounded border px-1">esc</kbd> to close
        </p>
      </div>
    </Dialog>
  );
}
