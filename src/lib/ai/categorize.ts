import { generateText, Output } from "ai";
import { aiModelId } from "@/lib/env";
import { normalizeTag, normalizeTagList, safeSlug, slugToLabel } from "@/lib/slug";
import {
  categorizationSchema,
  type CategorizationResult,
} from "@/lib/ai/schema";
import { buildCategorizePrompt, CATEGORIZE_INSTRUCTIONS, type FolderTaxonomyEntry } from "@/lib/ai/prompt";
import { extractJsonObject, JSON_OUTPUT_CONTRACT } from "@/lib/ai/json";
import type { Bookmark, Folder, Tag } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * AI auto-categorization.
 *
 * The generation step is injected (`generate`) so the whole pipeline can be
 * tested without a network call or an API key. Everything after generation is
 * deterministic: validation, dedupe, and RLS-scoped writes.
 */

export const CATEGORIZE_CHUNK_SIZE = 12;

export interface CategorizeDeps {
  supabase: SupabaseClient;
  userId: string;
  /** Injected model call; defaults to the AI Gateway via generateText. */
  generate?: (args: { instructions: string; prompt: string }) => Promise<CategorizationResult | null>;
}

export interface CategorizeResult {
  processed: number;
  foldersCreated: number;
  tagsApplied: number;
  skipped: number;
  failedChunks: number;
}

/**
 * Default generator: AI SDK 7 `generateText` + `Output.object`.
 *
 * Some Gateway models (notably `nvidia/nemotron-3.5-lightning-free`) reject the
 * structured-output `responseFormat`. Rather than leave every bookmark in the
 * Inbox, a failure falls back to plain text plus strict JSON extraction and Zod
 * validation. The result is identical in type; only the transport differs.
 */
export async function generateCategorization(args: {
  instructions: string;
  prompt: string;
}): Promise<CategorizationResult | null> {
  try {
    const result = await generateText({
      model: aiModelId(),
      instructions: args.instructions,
      prompt: args.prompt,
      output: Output.object({ schema: categorizationSchema }),
      temperature: 0.2,
    });
    if (result.output) return result.output;
    throw new Error("Model returned no structured output.");
  } catch (error) {
    console.warn(
      "[ai/categorize] structured output unavailable, falling back to JSON text",
      error instanceof Error ? error.message : error,
    );
    return generateCategorizationAsJsonText(args);
  }
}

async function generateCategorizationAsJsonText(args: {
  instructions: string;
  prompt: string;
}): Promise<CategorizationResult | null> {
  try {
    const result = await generateText({
      model: aiModelId(),
      instructions: `${args.instructions}\n\n${JSON_OUTPUT_CONTRACT}`,
      prompt: args.prompt,
      temperature: 0.2,
    });

    const parsed = categorizationSchema.safeParse(extractJsonObject(result.text));
    if (!parsed.success) {
      console.error("[ai/categorize] fallback JSON did not match the schema");
      return null;
    }
    return parsed.data;
  } catch (error) {
    // Non-fatal by design: bookmarks stay in the Inbox for a later retry.
    console.error("[ai/categorize] generation failed", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function categorizeBookmarks(
  bookmarkIds: string[],
  deps: CategorizeDeps,
): Promise<CategorizeResult> {
  const { supabase, userId, generate = generateCategorization } = deps;

  const summary: CategorizeResult = {
    processed: 0,
    foldersCreated: 0,
    tagsApplied: 0,
    skipped: 0,
    failedChunks: 0,
  };

  // Only load rows this user actually owns — ids come from the client.
  const { data: bookmarks, error } = await supabase
    .from("bookmarks")
    .select("id, full_text, author_handle, external_urls, is_archived")
    .in("id", bookmarkIds)
    .eq("user_id", userId);

  if (error) throw new Error(`Failed to load bookmarks: ${error.message}`);
  const owned = (bookmarks ?? []) as Array<
    Pick<Bookmark, "id" | "full_text" | "author_handle" | "external_urls">
  >;
  summary.skipped += bookmarkIds.length - owned.length;
  if (owned.length === 0) return summary;

  const [foldersResult, tagsResult] = await Promise.all([
    supabase.from("folders").select("id, name, ai_description").eq("user_id", userId),
    supabase.from("tags").select("name").eq("user_id", userId),
  ]);

  const folders = (foldersResult.data ?? []) as Array<Pick<Folder, "id" | "name" | "ai_description">>;
  const tagNames = ((tagsResult.data ?? []) as Array<Pick<Tag, "name">>).map((tag) => tag.name);

  // Cache slugs already present so a chunk never re-creates the same folder.
  const folderIdBySlug = new Map<string, string>();
  const { data: allFolders } = await supabase
    .from("folders")
    .select("id, slug")
    .eq("user_id", userId);
  for (const folder of (allFolders ?? []) as Array<{ id: string; slug: string }>) {
    folderIdBySlug.set(folder.slug, folder.id);
  }
  const knownFolderIds = new Set(folders.map((folder) => folder.id));

  // The prompt wants a `description` field; folder rows call it `ai_description`.
  const promptFolders: FolderTaxonomyEntry[] = folders.map((folder) => ({
    id: folder.id,
    name: folder.name,
    description: folder.ai_description,
  }));

  for (let index = 0; index < owned.length; index += CATEGORIZE_CHUNK_SIZE) {
    const chunk = owned.slice(index, index + CATEGORIZE_CHUNK_SIZE);
    const prompt = buildCategorizePrompt({ bookmarks: chunk, folders: promptFolders, tags: tagNames });

    let result: CategorizationResult | null;
    try {
      result = await generate({ instructions: CATEGORIZE_INSTRUCTIONS, prompt });
    } catch {
      summary.failedChunks += 1;
      continue;
    }

    if (!result) {
      summary.failedChunks += 1;
      continue;
    }

    const ownIds = new Set(chunk.map((bookmark) => bookmark.id));

    for (const item of result.items) {
      // Guard 1: the model may only speak about bookmarks in this chunk.
      if (!ownIds.has(item.bookmarkId)) continue;

      // Guard 2: a folder id is only usable when the user owns it.
      let folderId: string | null = null;
      if (item.existingFolderId && knownFolderIds.has(item.existingFolderId)) {
        folderId = item.existingFolderId;
      } else if (item.suggestedNewFolder) {
        const slug = safeSlug(item.suggestedNewFolder.name, "ai-folder");
        const existingId = folderIdBySlug.get(slug);
        if (existingId) {
          folderId = existingId;
        } else {
          const { data: created, error: folderError } = await supabase
            .from("folders")
            .insert({
              user_id: userId,
              name: item.suggestedNewFolder.name.trim().slice(0, 80),
              slug,
              color: item.suggestedNewFolder.color,
              ai_description: item.suggestedNewFolder.description.slice(0, 200),
              icon: "sparkles",
            })
            .select("id, slug")
            .single<{ id: string; slug: string }>();

          if (!folderError && created) {
            folderId = created.id;
            folderIdBySlug.set(created.slug, created.id);
            knownFolderIds.add(created.id);
            summary.foldersCreated += 1;
          }
        }
      }

      const tags = normalizeTagList(item.tags, 1, 4);

      const { error: updateError } = await supabase
        .from("bookmarks")
        .update({
          folder_id: folderId,
          ai_summary: item.summary.trim().slice(0, 240),
          eisenhower_quadrant: item.eisenhowerQuadrant,
        })
        .eq("id", item.bookmarkId)
        .eq("user_id", userId);

      if (updateError) {
        summary.skipped += 1;
        continue;
      }

      if (tags.length > 0) {
        summary.tagsApplied += await applyTags({
          supabase,
          userId,
          bookmarkId: item.bookmarkId,
          tags,
        });
      }

      summary.processed += 1;
    }
  }

  return summary;
}

/** Upsert tags by slug and replace the bookmark's tag links. */
async function applyTags(args: {
  supabase: SupabaseClient;
  userId: string;
  bookmarkId: string;
  tags: string[];
}): Promise<number> {
  const { supabase, userId, bookmarkId, tags } = args;

  const rows = tags.map((tag) => ({
    user_id: userId,
    name: slugToLabel(tag),
    slug: normalizeTag(tag),
    color: "#0ea5e9",
  }));

  const { data: upserted, error } = await supabase
    .from("tags")
    .upsert(rows, { onConflict: "user_id,slug" })
    .select("id, slug");

  if (error || !upserted) return 0;

  const tagIds = (upserted as Array<{ id: string }>).map((row) => row.id);
  if (tagIds.length === 0) return 0;

  // Replace rather than append so re-running triage is idempotent.
  await supabase.from("bookmark_tags").delete().eq("bookmark_id", bookmarkId);
  const { error: linkError } = await supabase.from("bookmark_tags").insert(
    tagIds.map((tagId) => ({ bookmark_id: bookmarkId, tag_id: tagId })),
  );

  return linkError ? 0 : tagIds.length;
}
