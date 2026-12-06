import { levelFromScore } from "@/lib/ai/jobs/progress";
import type { ResolvedFolder } from "@/lib/ai/plan";

/**
 * Deterministic interpretation of the routing decision's answers.
 *
 * Jev returns probabilities, not a database row. Everything between "the model
 * answered" and "we write this" lives here, as pure functions, so the mapping is
 * testable without a network call.
 */

export interface ChoiceAnswer {
  choice?: string;
  probabilities?: Record<string, number>;
}

export interface ScoreAnswer {
  score?: number;
}

export interface RawRouteAnswers {
  folder?: ChoiceAnswer;
  level?: ScoreAnswer;
}

export interface RouteAssignment {
  folderId: string | null;
  level: 0 | 1 | 2 | 3;
  confidence: number;
}

function probabilityOf(answer: ChoiceAnswer | undefined, label: string): number {
  if (!answer?.probabilities) return 0;
  const lower = label.toLowerCase();
  for (const [key, value] of Object.entries(answer.probabilities)) {
    if (key.toLowerCase() === lower) return value;
  }
  return 0;
}

/**
 * Resolve a folder `choice` answer to one of the user's own folder ids.
 *
 * Accepts either the folder name or its id, because smaller models sometimes
 * echo the id they were shown. A choice that matches nothing falls back to the
 * highest-probability known name, then to the provided fallback.
 */
export function resolveFolderChoice(
  answer: ChoiceAnswer | undefined,
  folders: readonly ResolvedFolder[],
  fallbackFolderId: string | null,
): { folderId: string | null; confidence: number } {
  if (!answer?.choice || folders.length === 0) {
    return { folderId: fallbackFolderId, confidence: 0 };
  }

  const needle = answer.choice.trim().toLowerCase();

  const byName = folders.find((folder) => folder.name.toLowerCase() === needle);
  if (byName) return { folderId: byName.id, confidence: probabilityOf(answer, byName.name) };

  const byId = folders.find((folder) => folder.id === answer.choice);
  if (byId) return { folderId: byId.id, confidence: probabilityOf(answer, byId.name) };

  // Unmatched label: take the most probable folder we actually know about.
  let best: { folderId: string; confidence: number } | null = null;
  for (const folder of folders) {
    const probability = probabilityOf(answer, folder.name);
    if (!best || probability > best.confidence) {
      best = { folderId: folder.id, confidence: probability };
    }
  }

  if (best && best.confidence > 0) return { folderId: best.folderId, confidence: best.confidence };
  return { folderId: fallbackFolderId, confidence: 0 };
}

/** Turn raw answers into the assignment the apply step writes. */
export function buildAssignment(
  answers: RawRouteAnswers,
  plan: { folders: readonly ResolvedFolder[] },
  options: { fallbackFolderId?: string | null } = {},
): RouteAssignment {
  const folder = resolveFolderChoice(answers.folder, plan.folders, options.fallbackFolderId ?? null);

  return {
    folderId: folder.folderId,
    level: levelFromScore(answers.level?.score ?? 0.5),
    confidence: folder.confidence,
  };
}

/**
 * One-line, human-readable description of what a run did, used as the job
 * `message` when it finishes.
 */
export function describeResult(args: {
  mode: "auto-sort" | "auto-tag";
  processed: number;
  foldersCreated: number;
  tagsCreated: number;
  tagsApplied: number;
}): string {
  const { mode, processed, foldersCreated, tagsCreated, tagsApplied } = args;
  const parts: string[] = [];

  if (mode === "auto-sort") {
    parts.push(`Sorted ${processed} bookmark${processed === 1 ? "" : "s"}`);
    if (foldersCreated > 0) parts.push(`${foldersCreated} new folder${foldersCreated === 1 ? "" : "s"}`);
  } else {
    parts.push(`Tagged ${processed} bookmark${processed === 1 ? "" : "s"}`);
    if (tagsApplied > 0) parts.push(`${tagsApplied} tag link${tagsApplied === 1 ? "" : "s"}`);
    if (tagsCreated > 0) parts.push(`${tagsCreated} new tag${tagsCreated === 1 ? "" : "s"}`);
  }

  return parts.join(" · ");
}
