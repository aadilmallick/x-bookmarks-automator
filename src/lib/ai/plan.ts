import { z } from "zod";
import { redactSensitive } from "@/lib/ai/redact";
import { safeSlug } from "@/lib/slug";
import type { Bookmark } from "@/lib/types";

/**
 * The organizing plan produced before any bookmark is touched.
 *
 * Two shapes exist on purpose:
 *   - `OrganizePlan` is what the model returns (names, not ids) and is validated
 *     with Zod before it can influence a write.
 *   - `ResolvedPlan` is what the database returns after folders and tags exist
 *     (ids included). Only the resolved plan is used for routing decisions.
 */

export const FOLDER_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#a855f7",
  "#14b8a6",
  "#f43f5e",
] as const;

export const planFolderSchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(200),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .describe("Hex color like #6366f1"),
  rationale: z
    .string()
    .max(240)
    .nullable()
    .describe("One line on what belongs here and why, or null."),
});

export const planTagSchema = z.object({
  name: z.string().min(1).max(40),
  description: z
    .string()
    .max(160)
    .describe("When this tag applies, in one short clause."),
});

export const organizePlanSchema = z.object({
  summary: z.string().min(1).max(400),
  folders: z.array(planFolderSchema).max(12),
  tags: z.array(planTagSchema).max(24),
});

export type OrganizePlan = z.infer<typeof organizePlanSchema>;
export type PlanFolder = z.infer<typeof planFolderSchema>;
export type PlanTag = z.infer<typeof planTagSchema>;

export interface ExistingFolder {
  id: string;
  name: string;
  slug: string;
  ai_description: string | null;
}

export interface ExistingTag {
  id: string;
  name: string;
  slug: string;
}

export interface ResolvedFolder {
  id: string;
  name: string;
  slug: string;
}

export interface ResolvedTag {
  id: string;
  name: string;
  slug: string;
}

export interface ResolvedPlan {
  summary: string;
  folders: ResolvedFolder[];
  tags: ResolvedTag[];
}

export const MAX_FOLDERS_PER_PLAN = 10;
export const MAX_TAGS_PER_PLAN = 18;

export function normalizePlan(input: unknown): OrganizePlan | null {
  const parsed = organizePlanSchema.safeParse(input);
  if (!parsed.success) return null;

  const seenFolders = new Set<string>();
  const folders = parsed.data.folders
    .map((folder) => ({
      ...folder,
      name: folder.name.trim().slice(0, 60),
      description: folder.description.trim().slice(0, 200),
      rationale: folder.rationale?.trim().slice(0, 240) ?? null,
    }))
    .filter((folder) => {
      const slug = safeSlug(folder.name);
      if (slug === "untitled" || seenFolders.has(slug)) return false;
      seenFolders.add(slug);
      return true;
    })
    .slice(0, MAX_FOLDERS_PER_PLAN);

  const seenTags = new Set<string>();
  const tags = parsed.data.tags
    .map((tag) => ({
      // Keep the model's spelling: initialisms like "RAG" or "AI/ML" must not
      // come back as "Rag" / "Ai Ml" just because we normalised the slug.
      name: tag.name.trim().slice(0, 40),
      description: tag.description.trim().slice(0, 160),
    }))
    .filter((tag) => {
      const slug = safeSlug(tag.name);
      if (!slug || seenTags.has(slug)) return false;
      seenTags.add(slug);
      return true;
    })
    .slice(0, MAX_TAGS_PER_PLAN);

  return { summary: parsed.data.summary.trim().slice(0, 400), folders, tags };
}

/**
 * Forgiving mapping from a model's plan-shaped object to the strict plan shape.
 *
 * The planner's output used to be validated against `organizePlanSchema`
 * directly, so a model that omitted a colour or a rationale got a validation
 * error and had to run the whole planning turn again — an extra round trip,
 * sometimes a timeout, and a job that looked stuck. Missing decoration is not a
 * reason to rechallenge the model: fill it in, keep the structure, and let
 * `normalizePlan` reject only what is genuinely unusable.
 */
export function coercePlan(input: unknown): OrganizePlan | null {
  if (!input || typeof input !== "object") return null;

  const raw = input as Record<string, unknown>;
  const summary =
    typeof raw.summary === "string" && raw.summary.trim().length > 0 ? raw.summary : "Organize plan";

  const folders = (Array.isArray(raw.folders) ? raw.folders : [])
    .map((item, index) => {
      const folder = (item ?? {}) as Record<string, unknown>;
      const name = typeof folder.name === "string" ? folder.name.trim() : "";
      const description =
        typeof folder.description === "string" ? folder.description.trim() : "";
      const color = typeof folder.color === "string" ? folder.color.trim() : "";
      const rationale = typeof folder.rationale === "string" ? folder.rationale : null;

      return {
        name,
        description: description.length > 0 ? description : `Bookmarks about ${name || "this theme"}.`,
        color: /^#[0-9a-fA-F]{6}$/.test(color)
          ? color
          : (FOLDER_COLORS[index % FOLDER_COLORS.length] ?? FOLDER_COLORS[0]!),
        rationale,
      };
    })
    .filter((folder) => folder.name.length > 0);

  const tags = (Array.isArray(raw.tags) ? raw.tags : [])
    .map((item) => {
      const tag = (item ?? {}) as Record<string, unknown>;
      return {
        name: typeof tag.name === "string" ? tag.name.trim() : "",
        description: typeof tag.description === "string" ? tag.description.trim() : "",
      };
    })
    .filter((tag) => tag.name.length > 0);

  // A plan with neither folders nor tags is not a plan; let the caller fall back
  // to its own default rather than "succeeding" with nothing to do.
  if (folders.length === 0 && tags.length === 0) return null;

  return normalizePlan({ summary, folders, tags });
}

/** Folders from the plan that do not exist yet (matched by slug). */
export function foldersToCreate(
  plan: OrganizePlan,
  existing: readonly ExistingFolder[],
): PlanFolder[] {
  const existingSlugs = new Set(existing.map((folder) => folder.slug));
  return plan.folders.filter((folder) => !existingSlugs.has(safeSlug(folder.name)));
}

/** Tags from the plan that do not exist yet (matched by slug). */
export function tagsToCreate(plan: OrganizePlan, existing: readonly ExistingTag[]): PlanTag[] {
  const existingSlugs = new Set(existing.map((tag) => tag.slug));
  return plan.tags.filter((tag) => !existingSlugs.has(safeSlug(tag.name)));
}

/**
 * A compact, token-cheap digest of bookmarks for prompts.
 *
 * One choke point for the AI pipelines: text is redacted (emails, phone numbers,
 * pasted keys, signed query params) before it can leave the process, then
 * truncated. Tweet text is still attacker-controlled, so callers must also wrap
 * the result in the untrusted-content delimiters.
 */
export interface DigestBookmark {
  id: string;
  author: string;
  text: string;
  linkCount: number;
  folder: string | null;
}

export function bookmarkDigest(
  bookmarks: ReadonlyArray<
    Pick<Bookmark, "id" | "author_handle" | "full_text" | "external_urls" | "folder_id">
  >,
  folders: ReadonlyArray<Pick<ExistingFolder, "id" | "name">>,
  options: { limit?: number; maxChars?: number } = {},
): DigestBookmark[] {
  const limit = options.limit ?? 40;
  const maxChars = options.maxChars ?? 220;
  const folderNameById = new Map(folders.map((folder) => [folder.id, folder.name]));

  return bookmarks.slice(0, limit).map((bookmark) => ({
    id: bookmark.id,
    author: `@${bookmark.author_handle}`,
    text: redactSensitive(bookmark.full_text.replace(/\s+/g, " ").trim()).slice(0, maxChars),
    linkCount: bookmark.external_urls?.length ?? 0,
    folder: bookmark.folder_id ? (folderNameById.get(bookmark.folder_id) ?? null) : null,
  }));
}
