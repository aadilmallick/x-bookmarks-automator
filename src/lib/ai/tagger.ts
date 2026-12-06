import "server-only";

import { generateText } from "ai";
import { z } from "zod";
import { aiModelId } from "@/lib/env";
import { extractJsonObject } from "@/lib/ai/json";
import { normalizeTag, slugToLabel } from "@/lib/slug";
import type { DigestBookmark } from "@/lib/ai/plan";
import { buildTaggerPrompt, TAGGER_INSTRUCTIONS } from "@/lib/ai/prompt";
import { tokensOf, type TokenUsage } from "@/lib/ai/telemetry";

/**
 * Auto-tag, one pass per batch.
 *
 * Tagging needs the same information twice over: which tags should exist, and
 * which bookmark gets which. Planning a vocabulary first and then routing it
 * through Jev cost a plan turn plus one decision call per bookmark for no extra
 * information, so this is one call per 24 bookmarks that answers both at once.
 *
 * Cross-batch consistency comes from the prompt, not from a plan: every batch
 * sees the user's current tag vocabulary, which includes the tags earlier
 * batches of the same run have already created.
 */

/** Bound on one batch call, so a hung request cannot stall the step. */
export const TAGGER_TIMEOUT_MS = 60_000;

/** Tags per bookmark. More than this is noise, not organisation. */
export const MAX_TAGS_PER_BOOKMARK = 3;

export interface TagAssignment {
  bookmarkId: string;
  /** Display labels; the worker resolves them to slugs and creates what is missing. */
  tagNames: string[];
}

export interface TagBatch {
  assignments: TagAssignment[];
}

const responseSchema = z.object({
  assignments: z
    .array(
      z.object({
        bookmarkId: z.string(),
        tags: z.array(z.string()).nullish(),
      }),
    )
    .nullish(),
});

const TAG_CONTRACT = [
  "Return ONLY a JSON object, no prose and no code fences, matching:",
  '{"assignments":[{"bookmarkId":string,"tags":string[]}]}',
].join(" ");

/**
 * Turn a model's tag batch into what the worker may write.
 *
 * Everything the model said is untrusted: ids are matched against the batch it
 * was given, tag names are normalised to slugs, and each bookmark is capped at
 * three tags. A tag name that does not exist yet is a proposal — the worker
 * creates it, which is how one call proposes *and* assigns the vocabulary.
 */
export function normalizeTagBatch(
  input: unknown,
  bookmarks: readonly DigestBookmark[],
): TagBatch | null {
  const parsed = responseSchema.safeParse(input);
  if (!parsed.success) return null;

  const knownIds = new Set(bookmarks.map((bookmark) => bookmark.id));
  const assignments: TagAssignment[] = [];

  for (const entry of parsed.data.assignments ?? []) {
    if (!knownIds.has(entry.bookmarkId)) continue;

    const slugs: string[] = [];
    for (const raw of entry.tags ?? []) {
      const slug = normalizeTag(raw);
      if (!slug || slugs.includes(slug)) continue;
      slugs.push(slug);
      if (slugs.length === MAX_TAGS_PER_BOOKMARK) break;
    }

    assignments.push({ bookmarkId: entry.bookmarkId, tagNames: slugs.map(slugToLabel) });
  }

  // Nothing usable means "this batch was not tagged", never "tagged with []".
  return assignments.length > 0 ? { assignments } : null;
}

/**
 * Tag one batch: read the current vocabulary, ask for assignments, return them.
 *
 * Returns null on a failed or unusable turn. The caller skips the batch and
 * keeps the progress of every other batch in the run.
 */
/** The batch plus what the turn cost, for the run's telemetry. */
export interface TaggedBatch {
  batch: TagBatch;
  tokens?: TokenUsage;
}

export async function tagBookmarkBatch(args: {
  bookmarks: readonly DigestBookmark[];
  vocabulary: readonly string[];
  instruction?: string | null;
}): Promise<TaggedBatch | null> {
  const prompt = buildTaggerPrompt({
    bookmarks: args.bookmarks,
    vocabulary: args.vocabulary,
    instruction: args.instruction,
  });

  try {
    const result = await generateText({
      model: aiModelId(),
      instructions: `${TAGGER_INSTRUCTIONS}\n\n${TAG_CONTRACT}`,
      prompt,
      temperature: 0.2,
      abortSignal: AbortSignal.timeout(TAGGER_TIMEOUT_MS),
    });

    const batch = normalizeTagBatch(extractJsonObject(result.text), args.bookmarks);
    if (!batch) {
      console.warn("[ai/tagger] batch returned no usable assignments");
      return null;
    }
    return { batch, tokens: tokensOf(result.usage) };
  } catch (error) {
    console.error(
      "[ai/tagger] batch failed",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}
