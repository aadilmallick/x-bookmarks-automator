import { fenceUntrusted } from "@/lib/ai/prompt";
import { redactSensitive } from "@/lib/ai/redact";
import type { BookmarkWithRelations } from "@/lib/types";

/**
 * Guardrails for the chat agent's mutating tools.
 *
 * Chat is the only AI surface driven by free-form user input, and its tool
 * results are fed back into the model's context. Two consequences, both handled
 * here so they are testable without a model or a database:
 *
 *   1. A tool result is context, not a trusted document. Bookmark text is fenced
 *      with the same delimiters prompts use, and redacted before it is returned.
 *   2. A model that has just read a poisoned bookmark must not be able to sweep
 *      the vault. A direct mutation is capped; larger work goes through the
 *      durable, Pro-gated, budgeted, undoable job.
 */

/** How many bookmarks one direct mutation may touch. */
export const MAX_DIRECT_MUTATIONS = 25;

/** A refusal message for an oversized mutation, or null when it fits. */
export function mutationLimitNote(count: number): string | null {
  if (count <= MAX_DIRECT_MUTATIONS) return null;
  return `Changing ${count} bookmarks in one call is too many (limit ${MAX_DIRECT_MUTATIONS}). Use start_organization for bulk work.`;
}

/** A bookmark as the model sees it: fenced, redacted and short. */
export function summarizeBookmark(bookmark: BookmarkWithRelations) {
  return {
    id: bookmark.id,
    author: `@${bookmark.author_handle}`,
    text: fenceUntrusted(
      redactSensitive(bookmark.full_text.replace(/\s+/g, " ").trim()).slice(0, 220),
    ),
    folder: bookmark.folder_id ?? null,
    tags: bookmark.tags.map((tag) => tag.name),
    savedAt: bookmark.created_at,
    url: `https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`,
  };
}
