import { generateText, streamText } from "ai";
import { aiModelId } from "@/lib/env";
import { BRIEF_INSTRUCTIONS, buildBriefPrompt } from "@/lib/ai/prompt";
import type { Bookmark, Folder } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Reading briefs and exports.
 *
 * `streamBrief` powers the interactive view; `renderBriefMarkdown` powers the
 * "Save to Docs" action and the Obsidian/JSON/CSV exports.
 */

export interface BriefSource {
  title: string;
  bookmarks: Array<
    Pick<Bookmark, "full_text" | "author_handle" | "external_urls" | "tweet_created_at" | "ai_summary">
  >;
}

export interface LoadBriefSourceArgs {
  supabase: SupabaseClient;
  userId: string;
  folderId?: string | null;
  bookmarkIds?: string[];
}

const BRIEF_BOOKMARK_FIELDS =
  "full_text, author_handle, external_urls, tweet_created_at, ai_summary";

/** Resolve the bookmarks a brief should cover, always scoped to the caller. */
export async function loadBriefSource({
  supabase,
  userId,
  folderId,
  bookmarkIds,
}: LoadBriefSourceArgs): Promise<BriefSource | null> {
  let title = "Saved bookmarks";

  if (folderId) {
    const { data: folder } = await supabase
      .from("folders")
      .select("id, name")
      .eq("id", folderId)
      .eq("user_id", userId)
      .maybeSingle<Pick<Folder, "id" | "name">>();
    if (!folder) return null;
    title = folder.name;
  }

  let query = supabase
    .from("bookmarks")
    .select(BRIEF_BOOKMARK_FIELDS)
    .eq("user_id", userId)
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(120);

  if (folderId) query = query.eq("folder_id", folderId);
  if (bookmarkIds && bookmarkIds.length > 0) query = query.in("id", bookmarkIds);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load brief source: ${error.message}`);
  if (!data || data.length === 0) return null;

  return { title, bookmarks: data as BriefSource["bookmarks"] };
}

/** Streaming variant for the live brief panel. */
export function streamBrief(source: BriefSource) {
  return streamText({
    model: aiModelId(),
    instructions: BRIEF_INSTRUCTIONS,
    prompt: buildBriefPrompt(source),
    temperature: 0.4,
  });
}

/** Non-streaming variant used by "Save to Docs". */
export async function renderBriefMarkdown(source: BriefSource): Promise<string> {
  const result = await generateText({
    model: aiModelId(),
    instructions: BRIEF_INSTRUCTIONS,
    prompt: buildBriefPrompt(source),
    temperature: 0.4,
  });
  return result.text.trim();
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * Obsidian-flavored Markdown with YAML frontmatter, one section per folder.
 * Bookmarks are grouped by folder name so a whole vault can be dropped into
 * Obsidian's file tree.
 */
export function bookmarksToObsidianMarkdown(args: {
  bookmarks: Bookmark[];
  folders: Array<Pick<Folder, "id" | "name">>;
  exportedAt?: Date;
}): string {
  const folderNameById = new Map(args.folders.map((folder) => [folder.id, folder.name]));
  const exportedAt = (args.exportedAt ?? new Date()).toISOString();

  const groups = new Map<string, Bookmark[]>();
  for (const bookmark of args.bookmarks) {
    const name = bookmark.folder_id ? (folderNameById.get(bookmark.folder_id) ?? "Unfiled") : "Unfiled";
    const bucket = groups.get(name) ?? [];
    bucket.push(bookmark);
    groups.set(name, bucket);
  }

  const lines: string[] = [
    "---",
    "title: MarkVault export",
    `exported_at: ${exportedAt}`,
    `bookmark_count: ${args.bookmarks.length}`,
    "source: MarkVault",
    "---",
    "",
    "# MarkVault export",
    "",
  ];

  for (const [folderName, items] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`## ${folderName}`, "");
    for (const bookmark of items) {
      lines.push(`### @${bookmark.author_handle}`, "");
      if (bookmark.ai_summary) lines.push(`> ${bookmark.ai_summary}`, "");
      lines.push(bookmark.full_text || "_(no text)_", "");
      for (const link of bookmark.external_urls) {
        lines.push(`- [${link.title ?? link.url}](${link.url})`);
      }
      if (bookmark.external_urls.length > 0) lines.push("");
      lines.push(
        `- Tweet: https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`,
        `- Saved: ${bookmark.created_at}`,
        bookmark.eisenhower_quadrant ? `- Quadrant: ${bookmark.eisenhower_quadrant}` : "",
        "",
      );
    }
  }

  return lines.filter((line) => line !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}

/** CSV with RFC-4180 quoting. */
export function bookmarksToCsv(bookmarks: Bookmark[]): string {
  const header = [
    "id",
    "x_tweet_id",
    "author_handle",
    "full_text",
    "url",
    "folder_id",
    "quadrant",
    "ai_summary",
    "created_at",
  ];

  const escape = (value: string | null | undefined): string => {
    const text = value ?? "";
    return `"${text.replace(/"/g, '""')}"`;
  };

  const rows = bookmarks.map((bookmark) =>
    [
      bookmark.id,
      bookmark.x_tweet_id,
      bookmark.author_handle,
      bookmark.full_text,
      `https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`,
      bookmark.folder_id,
      bookmark.eisenhower_quadrant,
      bookmark.ai_summary,
      bookmark.created_at,
    ]
      .map(escape)
      .join(","),
  );

  return [header.join(","), ...rows].join("\r\n");
}

/** JSON export that omits user-identifying internals. */
export function bookmarksToJson(bookmarks: Bookmark[], exportedAt = new Date()): string {
  return JSON.stringify(
    {
      app: "MarkVault",
      version: 1,
      exported_at: exportedAt.toISOString(),
      count: bookmarks.length,
      bookmarks: bookmarks.map((bookmark) => ({
        id: bookmark.id,
        tweet_id: bookmark.x_tweet_id,
        author: bookmark.author_handle,
        text: bookmark.full_text,
        url: `https://x.com/${bookmark.author_handle}/status/${bookmark.x_tweet_id}`,
        links: bookmark.external_urls,
        media: bookmark.media_items,
        folder_id: bookmark.folder_id,
        quadrant: bookmark.eisenhower_quadrant,
        summary: bookmark.ai_summary,
        created_at: bookmark.created_at,
      })),
    },
    null,
    2,
  );
}
