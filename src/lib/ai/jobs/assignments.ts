import type { PreviewAssignment } from "@/lib/ai/jobs/types";
import type { ResolvedFolder } from "@/lib/ai/plan";

/**
 * Storage and replay of a preview's per-bookmark decisions.
 *
 * The preview is a promise about what a run will do. Re-deciding on apply broke
 * that promise twice: it cost a model call per bookmark, and a decision model is
 * not deterministic, so counts could shift and a bookmark could land one folder
 * over. These functions keep the promise: `readAssignments` validates the stored
 * blob, `replayTargets` maps its folder slugs back onto the ids an apply's own
 * `materializeStep` just created.
 *
 * Everything here is pure, so the mapping is testable without a database or a
 * model call.
 */

/** A validated decision: an id to write, an id to write into, and the rung. */
export interface ReplayTarget {
  bookmarkId: string;
  folderId: string | null;
  level: number;
  confidence: number;
}

function levelOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(Math.max(Math.trunc(value), 0), 3);
}

function confidenceOf(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Read `ai_jobs.result.assignments` without trusting its shape.
 *
 * Unusable entries are dropped rather than failing the apply, and the first
 * decision for a bookmark wins so a duplicated id can never be written twice.
 * `null` means "no usable decisions" — the caller then decides to route afresh,
 * which is the pre-replay behaviour.
 */
export function readAssignments(value: unknown): PreviewAssignment[] | null {
  if (!Array.isArray(value)) return null;

  const seen = new Set<string>();
  const assignments: PreviewAssignment[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;

    const bookmarkId = typeof raw.bookmarkId === "string" ? raw.bookmarkId : "";
    if (!bookmarkId || seen.has(bookmarkId)) continue;

    const folder =
      raw.folder === null ? null : typeof raw.folder === "string" && raw.folder ? raw.folder : undefined;
    if (folder === undefined) continue;

    const level = levelOf(raw.level);
    const confidence = confidenceOf(raw.confidence);
    if (level === null || confidence === null) continue;

    seen.add(bookmarkId);
    assignments.push({ bookmarkId, folder, level, confidence });
  }

  return assignments.length > 0 ? assignments : null;
}

/**
 * Split one batch into the decisions the preview stored and the bookmarks it has
 * none for.
 *
 * A preview that lost a single decision to a flaky call used to be unreplayable
 * altogether, so one hiccup made its apply pay for all 300 again. The decisions
 * it did keep are exactly right for the bookmarks they name; only the gaps need
 * asking about, which is why this returns both halves rather than a verdict.
 */
export function splitReplay(args: {
  ids: readonly string[];
  assignments: readonly PreviewAssignment[];
}): { replayed: PreviewAssignment[]; missing: string[] } {
  const inBatch = new Set(args.ids);
  const replayed = args.assignments.filter((assignment) => inBatch.has(assignment.bookmarkId));
  const decided = new Set(replayed.map((assignment) => assignment.bookmarkId));

  return { replayed, missing: args.ids.filter((id) => !decided.has(id)) };
}

/**
 * Map a preview's folder slugs onto the ids the apply's plan now has.
 *
 * A decision for a folder the plan does not contain is reported, not guessed at:
 * filing those bookmarks somewhere else would be exactly the drift this replay
 * exists to prevent.
 */
export function replayTargets(args: {
  assignments: readonly PreviewAssignment[];
  folders: readonly Pick<ResolvedFolder, "id" | "slug">[];
}): { targets: ReplayTarget[]; unresolvedFolders: string[] } {
  const idBySlug = new Map(args.folders.map((folder) => [folder.slug, folder.id]));
  const targets: ReplayTarget[] = [];
  const unresolved = new Set<string>();

  for (const assignment of args.assignments) {
    let folderId: string | null = null;
    if (assignment.folder) {
      const resolved = idBySlug.get(assignment.folder);
      if (!resolved) {
        unresolved.add(assignment.folder);
        continue;
      }
      folderId = resolved;
    }

    targets.push({
      bookmarkId: assignment.bookmarkId,
      folderId,
      level: assignment.level,
      confidence: assignment.confidence,
    });
  }

  return { targets, unresolvedFolders: [...unresolved] };
}
