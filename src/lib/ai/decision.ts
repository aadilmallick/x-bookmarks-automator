import "server-only";

import { experimental_decide as decide } from "ai";
import { decisionModelId } from "@/lib/env";
import { buildAssignment, type RawRouteAnswers, type RouteAssignment } from "@/lib/ai/routing";
import type { DigestBookmark, ResolvedPlan } from "@/lib/ai/plan";
import {
  buildRouteState,
  FOLDER_ROUTING_INSTRUCTIONS,
  LEVEL_INSTRUCTIONS,
  LEVEL_LABELS,
} from "@/lib/ai/prompt";
import { DECISION_CONCURRENCY } from "@/lib/ai/jobs/progress";

/**
 * Per-bookmark routing through Jev (Vercel AI Gateway decision model).
 *
 * Why a decision model for this and a language model for the plan:
 *
 *   Deciding *what the folders should be* is a planning problem: it needs the
 *   whole set and the user's existing taxonomy, so it is one structured model
 *   call (`planner.ts`). Deciding *which folder this one bookmark belongs in* is
 *   a classification that repeats N times. Measured on this project (see
 *   DOCS/codebase/ai.md §11) a chat-model turn costs seconds and thousands of
 *   tokens, while one Jev choice costs ~170ms and ~500 tokens.
 *
 * Auto-tag does not come through here: it is one batched pass that proposes and
 * assigns tags in the same call (`tagger.ts`), which needs no per-item routing.
 */

export interface RoutedBookmark {
  bookmarkId: string;
  assignment: RouteAssignment;
}

export interface RouteBatchArgs {
  bookmarks: DigestBookmark[];
  plan: ResolvedPlan;
}

/** Criteria map a choice label to the line that describes it; names sell themselves. */
function criteriaFor(names: readonly string[]): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, name]));
}

async function routeOne(bookmark: DigestBookmark, args: RouteBatchArgs): Promise<RoutedBookmark> {
  const { plan } = args;
  const criteria = criteriaFor(plan.folders.map((folder) => folder.name));

  // No destination folder (the caller refuses to start such a run) — nothing to ask.
  if (Object.keys(criteria).length === 0) {
    return { bookmarkId: bookmark.id, assignment: buildAssignment({}, plan) };
  }

  const response = await decide({
    model: decisionModelId(),
    state: buildRouteState({
      bookmark,
      folders: plan.folders.map((folder) => folder.name),
    }),
    questions: {
      folder: {
        type: "choice",
        instructions: FOLDER_ROUTING_INSTRUCTIONS,
        criteria,
      },
      level: {
        type: "score",
        instructions: `${LEVEL_INSTRUCTIONS} Rate the depth a reader needs before this becomes useful.`,
        criteria: [...LEVEL_LABELS],
      },
    },
  });

  return {
    bookmarkId: bookmark.id,
    assignment: buildAssignment(
      { folder: response.answers.folder, level: response.answers.level } as RawRouteAnswers,
      plan,
    ),
  };
}

/**
 * Route a batch with bounded concurrency.
 *
 * A failed decision is skipped rather than failing the batch: one bad bookmark
 * must not discard the progress of the other 23 in the step.
 */
export async function routeBookmarkBatch(args: RouteBatchArgs): Promise<RoutedBookmark[]> {
  const results: RoutedBookmark[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = cursor;
      cursor += 1;
      const bookmark = args.bookmarks[index];
      if (!bookmark) return;

      try {
        results.push(await routeOne(bookmark, args));
      } catch (error) {
        console.warn(
          "[ai/routing] decision failed",
          bookmark.id,
          error instanceof Error ? error.message : error,
        );
      }
    }
  }

  const workers = Math.min(DECISION_CONCURRENCY, args.bookmarks.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}
