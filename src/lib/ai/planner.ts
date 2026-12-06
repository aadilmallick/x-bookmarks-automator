import "server-only";

import { generateText } from "ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiModelId } from "@/lib/env";
import { extractJsonObject } from "@/lib/ai/json";
import {
  bookmarkDigest,
  coercePlan,
  FOLDER_COLORS,
  type ExistingFolder,
  type OrganizePlan,
} from "@/lib/ai/plan";
import { buildPlannerPrompt, PLANNER_INSTRUCTIONS, type FolderCount } from "@/lib/ai/prompt";
import { tokensOf, type TokenUsage } from "@/lib/ai/telemetry";
import { safeSlug } from "@/lib/slug";
import type { Bookmark } from "@/lib/types";

/**
 * The planner: one structured model call that designs the folder taxonomy.
 *
 * Auto-sort only. Auto-tag needs no plan — its tags and their assignments come
 * from one batched pass in `tagger.ts` — so this file decides one thing: which
 * folders a batch of bookmarks should be sorted into.
 *
 * This used to be a Strands agent with four tools, but the tools only restated
 * context that already travels in the prompt, every call costs a slow model
 * round trip, and the measured runs spent 35–57 s to produce one plan argument.
 */

/** Bound on the planning turn, so a hung request cannot stall the step. */
export const PLANNER_TIMEOUT_MS = 90_000;

export interface PlannerArgs {
  folders: ExistingFolder[];
  bookmarks: Array<Pick<Bookmark, "id" | "author_handle" | "full_text" | "external_urls" | "folder_id">>;
  instruction?: string | null;
}

/** Appended to the system prompt so the model answers in the shape `coercePlan` reads. */
const PLAN_CONTRACT = [
  "Return ONLY a JSON object, no prose and no code fences, matching:",
  '{"summary":string,"folders":[{"name":string,"description":string,"color":"#6366f1","rationale":string|null}]}',
].join(" ");

/** Create-or-reuse a folder by slug. Idempotent so a retried step is safe. */
export async function ensureFolder(
  supabase: SupabaseClient,
  userId: string,
  input: { name: string; description: string; color?: string },
): Promise<{ id: string; name: string; created: boolean }> {
  const name = input.name.trim().slice(0, 60);
  const slug = safeSlug(name, "ai-folder");
  const description = input.description.trim().slice(0, 200);

  const { data: existing } = await supabase
    .from("folders")
    .select("id, name")
    .eq("user_id", userId)
    .eq("slug", slug)
    .maybeSingle<{ id: string; name: string }>();

  if (existing) return { ...existing, created: false };

  const { data: created, error } = await supabase
    .from("folders")
    .insert({
      user_id: userId,
      name,
      slug,
      color: input.color ?? FOLDER_COLORS[0],
      ai_description: description,
      icon: "sparkles",
    })
    .select("id, name")
    .single<{ id: string; name: string }>();

  if (error || !created) {
    throw new Error(`Could not create folder "${name}": ${error?.message ?? "unknown error"}`);
  }
  return { ...created, created: true };
}

function folderCounts(
  bookmarks: PlannerArgs["bookmarks"],
  folders: readonly ExistingFolder[],
): FolderCount[] {
  const counts = new Map<string, number>();
  for (const bookmark of bookmarks) {
    if (!bookmark.folder_id) continue;
    counts.set(bookmark.folder_id, (counts.get(bookmark.folder_id) ?? 0) + 1);
  }
  return folders.map((folder) => ({
    name: folder.name,
    description: folder.ai_description,
    count: counts.get(folder.id) ?? 0,
  }));
}

/**
 * Design the folder taxonomy for a batch.
 *
 * Returns null when the model gave nothing usable — the caller fails the job
 * before any folder or bookmark has been written, so "null" is always the safe,
 * no-side-effects outcome. `coercePlan` is deliberately forgiving so a missing
 * colour or rationale never costs a second planning turn.
 */
/** The plan plus what the turn cost, so the run's telemetry can report it. */
export interface PlannedOrganize {
  plan: OrganizePlan;
  tokens?: TokenUsage;
}

export async function buildOrganizePlan(args: PlannerArgs): Promise<PlannedOrganize | null> {
  // 30 bookmarks is enough signal for a taxonomy, and shorter excerpts keep the
  // planning turn to one round trip.
  const prompt = buildPlannerPrompt({
    total: args.bookmarks.length,
    folders: folderCounts(args.bookmarks, args.folders),
    bookmarks: bookmarkDigest(args.bookmarks, args.folders, { limit: 30, maxChars: 240 }),
    instruction: args.instruction,
  });

  try {
    const result = await generateText({
      model: aiModelId(),
      instructions: `${PLANNER_INSTRUCTIONS}\n\n${PLAN_CONTRACT}`,
      prompt,
      temperature: 0.2,
      abortSignal: AbortSignal.timeout(PLANNER_TIMEOUT_MS),
    });
    const plan = coercePlan(extractJsonObject(result.text));
    if (!plan) return null;
    return { plan, tokens: tokensOf(result.usage) };
  } catch (error) {
    console.error(
      "[ai/planner] planning failed",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
