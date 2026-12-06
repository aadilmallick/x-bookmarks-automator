"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, errorMessage } from "@/components/lib/client-api";
import { isActiveJob, type AiJob, type AiJobSnapshot, type JobKind } from "@/lib/ai/jobs/types";
import { pickResumablePreview } from "@/lib/ai/jobs/preview";

/**
 * Client side of a durable AI job.
 *
 * The browser never runs the job: it starts one, then long-polls a snapshot
 * endpoint. That is what makes the run survive a reload, a second tab, or the
 * user navigating away — and it is why the progress bar can stay truthful even
 * when the tab was closed for a minute.
 *
 * A snapshot is the whole job row, activity log included, so there is no cursor
 * and no client-side merge: each response simply replaces the job.
 */

export interface StartJobInput {
  kind: JobKind;
  bookmarkIds?: string[];
  folderId?: string | null;
  view?: "all" | "inbox" | "unread" | "links" | "archived" | "matrix";
  instruction?: string | null;
}

export interface UseAiJobResult {
  job: AiJob | null;
  running: boolean;
  elapsedMs: number;
  error: string | null;
  starting: boolean;
  /** True while a cancel is being confirmed and settled. */
  canceling: boolean;
  /** True while applying a preview or undoing a finished run. */
  acting: boolean;
  start: (input: StartJobInput) => Promise<AiJob | null>;
  cancel: () => Promise<void>;
  /** Run the same scope as the current preview, with writes enabled. */
  apply: () => Promise<void>;
  /** Restore the previous state of everything the current run changed. */
  undo: () => Promise<void>;
  dismiss: () => void;
  /** Adopt a job that was started elsewhere (e.g. by the chat agent's tool). */
  refresh: () => void;
}

/** Consecutive poll failures tolerated before the card reports an error. */
const MAX_POLL_FAILURES = 5;
/** How long the client keeps reading after a cancel, waiting for real counts. */
const SETTLE_MS = 30_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useAiJob(options: { onFinished?: (job: AiJob) => void } = {}): UseAiJobResult {
  const [job, setJob] = useState<AiJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [acting, setActing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const finishedRef = useRef<string | null>(null);
  const settleRef = useRef<AbortController | null>(null);
  const onFinishedRef = useRef(options.onFinished);
  useEffect(() => {
    onFinishedRef.current = options.onFinished;
  }, [options.onFinished]);

  const running = isActiveJob(job);

  // Reattach on load (new tab, reload) and whenever the chat agent may have
  // started one. Order matters: a live run wins, and only when nothing is running
  // does the newest still-applicable preview fill the card, which is how a
  // preview that finished while the tab was closed gets its Apply button back.
  const refresh = useCallback(() => {
    apiFetch<{ jobs: AiJob[]; recent?: AiJob[] }>("/api/ai/jobs")
      .then((data) => {
        const next = data.jobs[0] ?? pickResumablePreview(data.recent);
        if (next) setJob((current) => current ?? next);
      })
      .catch(() => {
        /* reattaching is best-effort */
      });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Long-poll while the job is active.
  // Depend on `jobId`/`active` rather than the job object: every snapshot
  // replaces that object, and depending on it would restart the loop on each
  // response.
  const jobId = job?.id ?? null;
  const active = isActiveJob(job);

  useEffect(() => {
    if (!jobId || !active) return;

    const controller = new AbortController();
    let stopped = false;
    let failures = 0;

    async function poll(): Promise<void> {
      while (!stopped) {
        try {
          const snapshot = await apiFetch<AiJobSnapshot>(`/api/ai/jobs/${jobId}`, {
            signal: controller.signal,
          });
          if (stopped) return;

          failures = 0;
          setJob(snapshot.job);
          if (snapshot.done) return;
        } catch (cause) {
          if (stopped || controller.signal.aborted) return;
          // A blip must not freeze the card for the rest of the run: back off,
          // retry, and only surface an error when it keeps failing.
          failures += 1;
          if (failures >= MAX_POLL_FAILURES) {
            setError(errorMessage(cause));
            return;
          }
          await sleep(2_000);
        }
      }
    }

    void poll();

    return () => {
      stopped = true;
      controller.abort();
    };
  }, [jobId, active]);

  // Elapsed timer, so "how long is it taking" is visible to the second.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  // Fire the completion callback exactly once per job.
  useEffect(() => {
    if (!job || isActiveJob(job)) return;
    if (finishedRef.current === job.id) return;
    finishedRef.current = job.id;
    onFinishedRef.current?.(job);
  }, [job]);

  const start = useCallback(
    async (input: StartJobInput): Promise<AiJob | null> => {
      setStarting(true);
      setError(null);
      finishedRef.current = null;

      try {
        const data = await apiFetch<{ job: AiJob }>("/api/ai/jobs", {
          method: "POST",
          body: input,
        });
        setJob(data.job);
        setNow(Date.now());
        return data.job;
      } catch (cause) {
        setError(errorMessage(cause));
        return null;
      } finally {
        setStarting(false);
      }
    },
    [],
  );

  /**
   * Cancel a job and follow it to its real end state.
   *
   * The endpoint writes the terminal status straight away, so the stop button
   * must not wait for it. But the workflow still finalises at its next step
   * boundary with the true counts ("Stopped after 12 of 26"), and the long poll
   * has already stopped by then — so this settle loop keeps reading snapshots
   * until the run reports its own outcome instead of freezing on "Canceling…".
   */
  const cancel = useCallback(async () => {
    if (!job) return;
    settleRef.current?.abort();
    const controller = new AbortController();
    settleRef.current = controller;
    setCanceling(true);
    setError(null);

    try {
      await apiFetch<{ ok: true }>(`/api/ai/jobs/${job.id}/cancel`, { method: "POST" });

      const deadline = Date.now() + SETTLE_MS;
      while (Date.now() < deadline && !controller.signal.aborted) {
        const snapshot = await apiFetch<AiJobSnapshot>(`/api/ai/jobs/${job.id}?wait=0`, {
          signal: controller.signal,
        });
        setJob(snapshot.job);

        const result = snapshot.job.result as { canceled?: boolean } | null;
        if (result?.canceled || snapshot.job.status === "failed") return;

        await sleep(1_500);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (settleRef.current === controller) {
        settleRef.current = null;
        setCanceling(false);
      }
    }
  }, [job]);

  /**
   * Apply the current preview.
   *
   * The server starts a normal job over the preview's stored scope and returns
   * it, so the card simply follows the new run — the preview stays as history.
   */
  const apply = useCallback(async () => {
    if (!job) return;
    setActing(true);
    setError(null);
    try {
      const data = await apiFetch<{ job: AiJob }>(`/api/ai/jobs/${job.id}/apply`, {
        method: "POST",
      });
      finishedRef.current = null;
      setJob(data.job);
      setNow(Date.now());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setActing(false);
    }
  }, [job]);

  /**
   * Undo a finished run, then re-read the row so the card shows the outcome.
   *
   * The endpoint restores in one pass; the snapshot afterwards is what proves it
   * (the results carry an `undoneAt` marker), rather than trusting the request.
   */
  const undo = useCallback(async () => {
    if (!job) return;
    setActing(true);
    setError(null);
    try {
      await apiFetch<{ result: { bookmarks: number } }>(`/api/ai/jobs/${job.id}/undo`, {
        method: "POST",
      });
      const snapshot = await apiFetch<AiJobSnapshot>(`/api/ai/jobs/${job.id}?wait=0`);
      setJob(snapshot.job);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setActing(false);
    }
  }, [job]);

  // Abandon an in-flight settle loop if the card is dismissed or the page goes away.
  useEffect(() => () => settleRef.current?.abort(), []);

  const dismiss = useCallback(() => {
    settleRef.current?.abort();
    settleRef.current = null;
    setCanceling(false);
    setJob(null);
    setError(null);
    finishedRef.current = null;
  }, []);

  const elapsedMs = job
    ? Math.max(
        0,
        (job.finished_at ? Date.parse(job.finished_at) : now) -
          (job.started_at ? Date.parse(job.started_at) : Date.parse(job.created_at)),
      )
    : 0;

  return {
    job,
    running,
    elapsedMs,
    error,
    starting,
    canceling,
    acting,
    start,
    cancel,
    apply,
    undo,
    dismiss,
    refresh,
  };
}
