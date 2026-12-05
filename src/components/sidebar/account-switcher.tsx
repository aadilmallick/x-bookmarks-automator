"use client";

import { Layers, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatRelative } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { XConnection } from "@/lib/types";

export function AccountSwitcher({
  connections,
  activeConnectionId,
  bookmarkCounts,
  syncingId,
  onSelect,
  onSync,
  onDisconnect,
  onConnect,
}: {
  connections: XConnection[];
  activeConnectionId: string | null;
  bookmarkCounts: Record<string, number>;
  syncingId: string | null;
  onSelect: (id: string | null) => void;
  onSync: (id: string) => void;
  onDisconnect: (connection: XConnection) => void;
  onConnect: () => void;
}) {
  return (
    <section aria-labelledby="accounts-heading">
      <div className="flex items-center justify-between px-3 pb-1.5">
        <h2
          id="accounts-heading"
          className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]"
        >
          Accounts
        </h2>
        <button
          type="button"
          onClick={onConnect}
          aria-label="Connect an X account"
          className="rounded p-1 text-[var(--muted)] transition-colors hover:bg-[var(--surface-alt)] hover:text-[var(--foreground)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      <ul className="space-y-0.5 px-1.5">
        <li>
          <button
            type="button"
            onClick={() => onSelect(null)}
            aria-current={activeConnectionId === null ? "true" : undefined}
            className={cn(
              "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors",
              activeConnectionId === null
                ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                : "text-[var(--foreground)] hover:bg-[var(--surface-alt)]",
            )}
          >
            <Layers className="h-4 w-4 shrink-0" aria-hidden />
            <span className="flex-1 truncate font-medium">All accounts</span>
          </button>
        </li>

        {connections.map((connection) => {
          const active = activeConnectionId === connection.id;
          const syncing = syncingId === connection.id;
          return (
            <li key={connection.id}>
              <div
                className={cn(
                  "group flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
                  active ? "bg-[var(--brand-soft)]" : "hover:bg-[var(--surface-alt)]",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(connection.id)}
                  aria-current={active ? "true" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Avatar
                    src={connection.avatar_url}
                    name={connection.x_username}
                    size={22}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-[13px] font-medium",
                        active ? "text-[var(--brand)]" : "text-[var(--foreground)]",
                      )}
                    >
                      @{connection.x_username}
                    </span>
                    <span className="block truncate text-[10px] text-[var(--muted)]">
                      {bookmarkCounts[connection.id] !== undefined
                        ? `${bookmarkCounts[connection.id]} saved · `
                        : ""}
                      {connection.sync_status === "error"
                        ? "sync failed"
                        : formatRelative(connection.last_synced_at)}
                    </span>
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => onSync(connection.id)}
                    disabled={syncing}
                    aria-label={`Sync @${connection.x_username}`}
                    title="Sync now"
                    className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--foreground)] disabled:opacity-50"
                  >
                    <RefreshCw className={cn("h-3 w-3", syncing && "animate-spin")} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDisconnect(connection)}
                    aria-label={`Disconnect @${connection.x_username}`}
                    title="Disconnect"
                    className="rounded p-1 text-[var(--muted)] transition-colors hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden />
                  </button>
                </div>
              </div>
              {connection.sync_status === "error" && connection.last_error ? (
                <p className="mx-2 mb-1 rounded bg-[var(--danger)]/10 px-2 py-1 text-[10px] leading-snug text-[var(--danger)]">
                  {connection.last_error}
                </p>
              ) : null}
            </li>
          );
        })}

        {connections.length === 0 ? (
          <li className="px-2 py-2">
            <Button variant="secondary" size="sm" className="w-full" onClick={onConnect}>
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Connect X account
            </Button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
