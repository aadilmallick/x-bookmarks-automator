"use client";

import { AlertTriangle, Check, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/feedback";
import { formatElapsed } from "@/lib/ai/jobs/progress";
import { JOB_LABELS, isActiveJob, readJobResult, type AiJob } from "@/lib/ai/jobs/types";
import { previewAgeHours, previewAppliedAt, previewIsStale } from "@/lib/ai/jobs/preview";
import { describeTelemetry, isRunTelemetry } from "@/lib/ai/telemetry";
import { cn } from "@/lib/utils";

/** "12m", "3h", "2d": how long ago a preview was made, for the card's one line. */
function ageLabel(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
}

/**
 * Floating card for a durable AI job.
 *
 * Three things the card is loud about: which step the AI is on, what it is doing
 * right now, and how long it has taken. The activity log is part of the job row,
 * so there is nothing to stitch together.
 *
 * The card is also where preview and undo become usable:
 *   - a dry run ends with a summary of what *would* change and an Apply button;
 *   - a real run ends with Undo, which restores what it touched.
 */
export function JobCard({
  job,
  elapsedMs,
  error,
  canceling = false,
  acting = false,
  onCancel,
  onApply,
  onUndo,
  onDismiss,
}: {
  job: AiJob | null;
  elapsedMs: number;
  error: string | null;
  /** A cancel is in flight and the run is settling. */
  canceling?: boolean;
  /** An apply or undo is in flight. */
  acting?: boolean;
  onCancel: () => void;
  onApply: () => void;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const logRef = useRef<HTMLDivElement>(null);
  const active = isActiveJob(job);
  const failed = job?.status === "failed" || Boolean(error);
  const canceled = job?.status === "canceled";
  const log = job?.log ?? [];

  const result = readJobResult(job);
  const preview = result.preview ?? null;
  const undone = Boolean(result.undoneAt);
  const telemetry = isRunTelemetry(result.telemetry) ? result.telemetry : null;
  // A preview is a promise about one vault state: show its age, and never offer
  // Apply for one that is already applied or too old for the server to accept.
  const appliedAt = previewAppliedAt(job);
  const previewAge = preview ? previewAgeHours(job) : null;
  const previewStale = Boolean(preview) && !appliedAt && previewIsStale(job);

  // Keep the newest line visible without stealing the page scroll.
  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [log.length]);

  if (!job && !error) return null;

  const visible = log.slice(-6);
  const progress = job?.progress ?? 0;
  const showApply = Boolean(preview) && !active && !undone && !appliedAt && !previewStale;
  const showUndo = Boolean(job?.status === "succeeded") && !undone && !preview;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "pointer-events-auto fixed bottom-24 right-4 z-40 w-[min(92vw,23rem)] overflow-hidden rounded-xl border",
        "bg-[var(--surface)] shadow-2xl",
      )}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full",
            failed ? "bg-[var(--danger)]/15 text-[var(--danger)]" : "bg-[var(--brand-soft)] text-[var(--brand)]",
          )}
        >
          {failed ? (
            <AlertTriangle className="h-3 w-3" aria-hidden />
          ) : canceled ? (
            <Square className="h-3 w-3 fill-current" aria-hidden />
          ) : job && !active ? (
            <Check className="h-3 w-3" aria-hidden />
          ) : (
            <Sparkles className="h-3 w-3" aria-hidden />
          )}
        </span>

        <p className="min-w-0 flex-1 truncate text-[12px] font-semibold">
          {job ? JOB_LABELS[job.kind] : "AI job"}
          {job?.dry_run ? (
            <span className="ml-1.5 rounded bg-[var(--surface-alt)] px-1 py-0.5 text-[10px] font-medium text-[var(--muted)]">
              Preview
            </span>
          ) : null}
          {job && job.total_items > 0 ? (
            <span className="ml-1.5 font-normal text-[var(--muted)]">
              {job.processed}/{job.total_items}
            </span>
          ) : null}
        </p>

        <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
          {formatElapsed(elapsedMs)}
        </span>

        {!active ? (
          <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label="Dismiss job">
            <X className="h-3 w-3" aria-hidden />
          </Button>
        ) : null}
      </div>

      <div className="px-3 pt-2.5">
        <div className="h-1 overflow-hidden rounded-full bg-[var(--surface-alt)]">
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 ease-out",
              failed ? "bg-[var(--danger)]" : "bg-[var(--brand)]",
            )}
            style={{ width: `${active ? Math.max(progress, 4) : progress}%` }}
          />
        </div>

        <div className="mt-2 flex items-start gap-1.5">
          {active ? <Spinner className="mt-0.5 h-3 w-3 shrink-0" /> : null}
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-medium">
              {active
                ? (job?.step_label ?? "Working")
                : (job?.message ?? (failed ? "Failed" : canceled ? "Canceled" : "Finished"))}
            </p>
            {active && job?.message ? (
              <p className="truncate text-[11px] text-[var(--muted)]">{job.message}</p>
            ) : null}
            {!active && telemetry ? (
              <p className="truncate text-[10.5px] text-[var(--muted)]">
                {describeTelemetry(telemetry)}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {preview && !active ? (
        <div className="mt-2 space-y-1 border-t px-3 pt-2">
          <p className="flex items-center justify-between gap-2 text-[10.5px] font-medium uppercase tracking-wide text-[var(--muted)]">
            <span>
              Would change {preview.bookmarks} bookmark{preview.bookmarks === 1 ? "" : "s"}
            </span>
            {previewAge !== null ? (
              <span className="shrink-0 font-normal normal-case tracking-normal">
                previewed {ageLabel(previewAge)} ago
              </span>
            ) : null}
          </p>
          {appliedAt ? (
            <p className="text-[10.5px] text-[var(--brand)]">Already applied.</p>
          ) : previewStale ? (
            <p className="text-[10.5px] text-[var(--danger)]">
              Too old to apply — preview again to file these.
            </p>
          ) : null}
          {preview.folders.slice(0, 4).map((folder) => (
            <p key={folder.name} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate">
                {folder.name}
                {folder.existing ? (
                  <span className="ml-1 text-[10px] text-[var(--muted)]">existing</span>
                ) : (
                  <span className="ml-1 text-[10px] text-[var(--brand)]">new</span>
                )}
              </span>
              <span className="tabular-nums text-[var(--muted)]">{folder.count}</span>
            </p>
          ))}
          {preview.tags.length > 0 ? (
            <p className="truncate text-[10.5px] text-[var(--muted)]">
              {preview.tags.slice(0, 6).map((tag) => `${tag.name} (${tag.count})`).join(" · ")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div
        ref={logRef}
        className="mt-2 max-h-24 space-y-0.5 overflow-y-auto px-3 pb-2"
        aria-label="Recent job steps"
      >
        {visible.length === 0 ? (
          <p className="text-[11px] text-[var(--muted)]">Waiting for the first step…</p>
        ) : (
          visible.map((entry, index) => (
            <p
              key={`${entry.at}-${index}`}
              className={cn(
                "truncate text-[10.5px] leading-relaxed",
                entry.kind === "error"
                  ? "text-[var(--danger)]"
                  : entry.kind === "result"
                    ? "text-[var(--brand)]"
                    : "text-[var(--muted)]",
              )}
            >
              <span className="tabular-nums opacity-60">
                {new Date(entry.at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>{" "}
              {entry.label}
              {entry.detail ? ` — ${entry.detail}` : ""}
            </p>
          ))
        )}
      </div>

      {error ? (
        <p className="border-t px-3 py-1.5 text-[11px] text-[var(--danger)]">{error}</p>
      ) : null}

      <div className="flex items-center justify-end gap-1.5 border-t px-3 py-2">
        {active ? (
          <Button size="sm" variant="secondary" onClick={onCancel} disabled={canceling} loading={canceling}>
            {canceling ? "Stopping…" : "Stop"}
          </Button>
        ) : (
          <>
            {showUndo ? (
              <Button size="sm" variant="secondary" onClick={onUndo} disabled={acting} loading={acting}>
                <RotateCcw className="h-3 w-3" aria-hidden />
                Undo
              </Button>
            ) : null}
            {showApply ? (
              <Button size="sm" variant="primary" onClick={onApply} disabled={acting} loading={acting}>
                Apply
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={onDismiss}>
              Close
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
