import "server-only";

import { toolDefinition } from "@tanstack/ai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BOOKMARK_SELECT, mapBookmarkRows, type RawBookmarkRow } from "@/lib/bookmarks";
import { getProfile } from "@/lib/auth";
import { isActiveSubscription } from "@/lib/plan";
import { AI_OPT_OUT_MESSAGE, isAiEnabled } from "@/lib/ai/access";
import { ensureFolder } from "@/lib/ai/planner";
import { mutationLimitNote, summarizeBookmark } from "@/lib/ai/chat/guard";
import { EmptyScopeError, resolveJobScope } from "@/lib/ai/jobs/scope";
import { startOrganizationJob } from "@/lib/ai/jobs/start";
import { applyPreviewForUser } from "@/lib/ai/jobs/apply-preview";
import { getJobForUser } from "@/lib/ai/jobs/store";
import { readJobResult } from "@/lib/ai/jobs/types";
import { FOLDER_COLORS } from "@/lib/ai/plan";
import { normalizeTag, slugToLabel } from "@/lib/slug";
import type { Folder, Tag } from "@/lib/types";

/**
 * Tools the chat agent can call.
 *
 * Everything runs through the caller's RLS-scoped client, so a tool can never
 * reach a row the user does not own — the model does not have to be trusted
 * with authorization, only with intent.
 *
 * The tool set is deliberately small (nine). Every tool result costs a model
 * turn, and on the free Gateway models a turn is ~4s, so breadth here is
 * directly felt as latency. The two organization tools are split into preview
 * and apply only because that is the one flow where spending without a
 * confirmation would be indefensible.
 */

export interface ChatToolDeps {
  supabase: SupabaseClient;
  userId: string;
}

const MAX_SEARCH_RESULTS = 12;

async function folderByName(
  supabase: SupabaseClient,
  userId: string,
  name: string,
): Promise<Pick<Folder, "id" | "name"> | null> {
  const { data } = await supabase
    .from("folders")
    .select("id, name")
    .eq("user_id", userId)
    .ilike("name", name.trim())
    .maybeSingle<Pick<Folder, "id" | "name">>();
  return data ?? null;
}

export function createChatTools({ supabase, userId }: ChatToolDeps) {
  const searchBookmarks = toolDefinition({
    name: "search_bookmarks",
    description:
      "Search the user's saved bookmarks by free text, folder name, or tag name. Returns up to 12 results with ids.",
    inputSchema: z.object({
      query: z.string().max(200).nullish().describe("Full-text search terms, e.g. \"pricing experiments\"."),
      folderName: z.string().max(80).nullish().describe("Restrict to a folder by its exact name."),
      tagName: z.string().max(40).nullish().describe("Restrict to a tag by its exact name."),
      unreadOnly: z.boolean().nullish(),
      limit: z.number().int().min(1).max(25).nullish(),
    }),
  }).server(async (input) => {
    const limit = Math.min(input.limit ?? MAX_SEARCH_RESULTS, MAX_SEARCH_RESULTS);

    let query = supabase
      .from("bookmarks")
      .select(BOOKMARK_SELECT)
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (input.unreadOnly) query = query.eq("is_read", false);

    if (input.folderName) {
      const folder = await folderByName(supabase, userId, input.folderName);
      if (!folder) return { bookmarks: [], note: `No folder named "${input.folderName}".` };
      query = query.eq("folder_id", folder.id);
    }

    if (input.tagName) {
      const { data: tag } = await supabase
        .from("tags")
        .select("id")
        .eq("user_id", userId)
        .ilike("name", input.tagName.trim())
        .maybeSingle<Pick<Tag, "id">>();
      if (!tag) return { bookmarks: [], note: `No tag named "${input.tagName}".` };

      const { data: links } = await supabase
        .from("bookmark_tags")
        .select("bookmark_id")
        .eq("tag_id", tag.id)
        .limit(200);
      const ids = (links ?? []).map((row: { bookmark_id: string }) => row.bookmark_id);
      if (ids.length === 0) return { bookmarks: [] };
      query = query.in("id", ids);
    }

    if (input.query && input.query.trim().length > 0) {
      query = query.textSearch("fts", input.query.trim(), { type: "websearch", config: "english" });
    }

    const { data, error } = await query;
    if (error) return { bookmarks: [], note: "The search failed." };

    const rows = mapBookmarkRows(data as unknown as RawBookmarkRow[]);
    return { bookmarks: rows.map(summarizeBookmark), count: rows.length };
  });

  const listTaxonomy = toolDefinition({
    name: "list_taxonomy",
    description: "List the user's folders (with bookmark counts) and tags.",
    inputSchema: z.object({}),
  }).server(async () => {
    const [foldersResult, tagsResult, folderUsage] = await Promise.all([
      supabase.from("folders").select("id, name, ai_description").eq("user_id", userId).order("name"),
      supabase.from("tags").select("id, name").eq("user_id", userId).order("name"),
      supabase.from("bookmarks").select("folder_id").eq("user_id", userId).eq("is_archived", false).limit(2000),
    ]);

    const counts = new Map<string, number>();
    for (const row of (folderUsage.data ?? []) as Array<{ folder_id: string | null }>) {
      if (!row.folder_id) continue;
      counts.set(row.folder_id, (counts.get(row.folder_id) ?? 0) + 1);
    }

    const folders = ((foldersResult.data ?? []) as Array<Pick<Folder, "id" | "name" | "ai_description">>).map(
      (folder) => ({
        name: folder.name,
        description: folder.ai_description,
        bookmarks: counts.get(folder.id) ?? 0,
      }),
    );
    const inbox = ((folderUsage.data ?? []) as Array<{ folder_id: string | null }>).filter(
      (row) => row.folder_id === null,
    ).length;

    return {
      folders,
      inbox,
      tags: ((tagsResult.data ?? []) as Array<Pick<Tag, "name">>).map((tag) => tag.name),
    };
  });

  const fileBookmarks = toolDefinition({
    name: "file_bookmarks",
    description:
      "Move bookmarks into a folder by name. Omit folderName (or pass null) to move them back to the Inbox.",
    inputSchema: z.object({
      bookmarkIds: z.array(z.string().uuid()).min(1).max(200),
      folderName: z.string().max(80).nullish(),
    }),
  }).server(async (input) => {
    const refusal = mutationLimitNote(input.bookmarkIds.length);
    if (refusal) return { updated: 0, note: refusal };

    let folderId: string | null = null;

    if (input.folderName) {
      const folder = await folderByName(supabase, userId, input.folderName);
      if (!folder) return { updated: 0, note: `No folder named "${input.folderName}".` };
      folderId = folder.id;
    }

    const { data, error } = await supabase
      .from("bookmarks")
      .update({ folder_id: folderId })
      .in("id", input.bookmarkIds)
      .eq("user_id", userId)
      .select("id");

    if (error) return { updated: 0, note: "The move failed." };
    return { updated: (data ?? []).length, folder: input.folderName ?? "Inbox" };
  });

  const tagBookmarks = toolDefinition({
    name: "tag_bookmarks",
    description: "Add tags to bookmarks. Tags are created if they do not exist yet.",
    inputSchema: z.object({
      bookmarkIds: z.array(z.string().uuid()).min(1).max(200),
      tags: z.array(z.string().min(1).max(40)).min(1).max(4),
    }),
  }).server(async (input) => {
    const refusal = mutationLimitNote(input.bookmarkIds.length);
    if (refusal) return { linked: 0, note: refusal };

    const rows = input.tags
      .map((tag) => normalizeTag(tag))
      .filter((slug) => slug.length > 0)
      .map((slug, index) => ({
        user_id: userId,
        name: slugToLabel(slug),
        slug,
        color: FOLDER_COLORS[index % FOLDER_COLORS.length],
      }));

    if (rows.length === 0) return { linked: 0 };

    const { data: tags, error } = await supabase
      .from("tags")
      .upsert(rows, { onConflict: "user_id,slug" })
      .select("id, name");

    if (error || !tags) return { linked: 0, note: "Could not create those tags." };

    const { error: linkError } = await supabase.from("bookmark_tags").upsert(
      (tags as Array<{ id: string }>).flatMap((tag) =>
        input.bookmarkIds.map((bookmarkId) => ({ bookmark_id: bookmarkId, tag_id: tag.id })),
      ),
      { onConflict: "bookmark_id,tag_id", ignoreDuplicates: true },
    );

    if (linkError) return { linked: 0, note: "Could not attach those tags." };
    return { linked: tags.length, tagNames: (tags as Array<{ name: string }>).map((tag) => tag.name) };
  });

  const createFolder = toolDefinition({
    name: "create_folder",
    description: "Create a folder. Reuses an existing folder with the same name.",
    inputSchema: z.object({
      name: z.string().min(1).max(60),
      description: z.string().min(1).max(200),
    }),
  }).server(async (input) => {
    const folder = await ensureFolder(supabase, userId, input);
    return { name: folder.name, created: folder.created };
  });

  const organizationInput = z.object({
    kind: z.enum(["auto-sort", "auto-tag"]),
    scope: z
      .enum(["selection", "folder", "inbox", "all"])
      .describe("selection needs bookmarkIds; folder needs folderName."),
    bookmarkIds: z.array(z.string().uuid()).max(300).nullish(),
    folderName: z.string().max(80).nullish(),
    instruction: z.string().max(500).nullish(),
  });

  type OrganizationInput = z.infer<typeof organizationInput>;

  /**
   * Start an organization run, preview or real.
   *
   * One body for both tools: the gates, the Pro check and the scope resolution
   * must be identical whether the run will write or only report, otherwise
   * "preview" becomes a cheaper way in than the real thing.
   */
  async function startOrganization(
    input: OrganizationInput,
    dryRun: boolean,
  ): Promise<{ ok: boolean; jobId?: string; kind?: string; bookmarks?: number; note: string }> {
    // The tool must honour the same gates as the HTTP route it stands in for:
    // without this, the chat agent would be a way around the Pro gate and the
    // user's AI opt-out. A preview is a full run with writes suppressed, so it
    // is still a spend and gets the same checks.
    const profile = await getProfile(supabase, userId);
    if (!isAiEnabled(profile)) return { ok: false, note: AI_OPT_OUT_MESSAGE };
    if (!isActiveSubscription(profile)) {
      return { ok: false, note: "AI organization is a Pro feature. Upgrade to use it." };
    }

    try {
      let folderId: string | null = null;
      if (input.scope === "folder") {
        if (!input.folderName) return { ok: false, note: "Name the folder to organize." };
        const folder = await folderByName(supabase, userId, input.folderName);
        if (!folder) return { ok: false, note: `No folder named "${input.folderName}".` };
        folderId = folder.id;
      }

      const resolved = await resolveJobScope({
        supabase,
        userId,
        request:
          input.scope === "selection"
            ? { bookmarkIds: input.bookmarkIds ?? [] }
            : { folderId, view: input.scope === "inbox" ? "inbox" : "all" },
      });

      const job = await startOrganizationJob({
        userId,
        kind: input.kind,
        ids: resolved.ids,
        scope: resolved.scope,
        instruction: input.instruction ?? null,
        dryRun,
      });

      return {
        ok: true,
        jobId: job.id,
        kind: input.kind,
        bookmarks: resolved.ids.length,
        note: dryRun
          ? "Preview started — nothing has been changed. Poll job_status with this id; once it finishes it reports the folders and counts. Call apply_preview only if the user confirms."
          : "Running in the background. Progress appears in the job card.",
      };
    } catch (error) {
      if (error instanceof EmptyScopeError) return { ok: false, note: error.message };
      return {
        ok: false,
        note: error instanceof Error ? error.message : "Could not start that job.",
      };
    }
  }

  const startOrganizationTool = toolDefinition({
    name: "start_organization",
    description:
      "Start a background auto-sort (folders + curriculum order) or auto-tag job that really writes. Use this only when the user asks to run it now; otherwise preview_organization first.",
    inputSchema: organizationInput,
  }).server(async (input) => startOrganization(input, false));

  const previewOrganization = toolDefinition({
    name: "preview_organization",
    description:
      "Dry run: compute what an auto-sort or auto-tag run would do and store it, changing nothing. Returns a jobId; poll job_status for the folders and counts, then apply_preview once the user confirms.",
    inputSchema: organizationInput,
  }).server(async (input) => startOrganization(input, true));

  const applyPreview = toolDefinition({
    name: "apply_preview",
    description:
      "Apply a preview the user has confirmed. Files the bookmarks exactly as the preview showed, with no new model calls. Refuses a stale, undone or already-applied preview.",
    inputSchema: z.object({
      previewId: z
        .string()
        .uuid()
        .describe("The jobId preview_organization returned."),
    }),
  }).server(async (input) => {
    // Every gate, the ownership check and the budget live in the helper, so this
    // tool cannot be a cheaper path than the button that calls the same helper.
    const outcome = await applyPreviewForUser({ supabase, userId, previewId: input.previewId });
    if (!outcome.ok) {
      return { ok: false, status: outcome.status, note: outcome.error };
    }

    return {
      ok: true,
      jobId: outcome.job.id,
      bookmarks: outcome.totalItems,
      note: "Applying the preview in the background. Progress appears in the job card.",
    };
  });

  const jobStatus = toolDefinition({
    name: "job_status",
    description:
      "Check the status and current step of a background job. A finished preview also reports what it would change.",
    inputSchema: z.object({ jobId: z.string().uuid() }),
  }).server(async (input) => {
    const job = await getJobForUser(supabase, userId, input.jobId);
    if (!job) return { found: false };

    // A preview's counts live on the job row, so this is the one call that lets
    // the agent report them instead of guessing.
    const preview = readJobResult(job).preview ?? null;

    return {
      found: true,
      status: job.status,
      step: job.step_label,
      progress: job.progress,
      processed: job.processed,
      total: job.total_items,
      message: job.message,
      error: job.error,
      preview: preview
        ? {
            bookmarks: preview.bookmarks,
            folders: preview.folders,
            tags: preview.tags,
          }
        : null,
      recent: (job.log ?? []).slice(-6).map((entry) => ({
        label: entry.label,
        detail: entry.detail,
      })),
    };
  });

  return [
    searchBookmarks,
    listTaxonomy,
    fileBookmarks,
    tagBookmarks,
    createFolder,
    startOrganizationTool,
    previewOrganization,
    applyPreview,
    jobStatus,
  ];
}
