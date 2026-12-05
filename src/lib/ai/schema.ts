import { z } from "zod";

/**
 * The structured-output contract for AI triage.
 *
 * Rules that matter for reliability:
 *  - Every field is REQUIRED, using `nullable()` instead of `optional()`.
 *    Provider structured-output modes (OpenAI strict, JSON schema) reject
 *    schemas with optional properties.
 *  - Enums are closed so a hallucinated quadrant cannot reach the database.
 *  - The model returns ids we already own; we still re-validate every id
 *    against the user's own rows before writing (see categorize.ts).
 */

export const EISENHOWER_VALUES = ["do_now", "schedule", "delegate", "archive"] as const;

export const folderSuggestionSchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(200),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .describe("Hex color like #6366f1"),
});

export const categorizedBookmarkSchema = z.object({
  bookmarkId: z.string().min(1),
  existingFolderId: z
    .string()
    .nullable()
    .describe("Id of the best matching existing folder, or null when none fit."),
  suggestedNewFolder: folderSuggestionSchema
    .nullable()
    .describe("A new folder to create only when no existing folder fits."),
  tags: z
    .array(z.string().min(1).max(40))
    .min(1)
    .max(4)
    .describe("2-4 lowercase kebab-case tags."),
  eisenhowerQuadrant: z.enum(EISENHOWER_VALUES),
  summary: z.string().min(1).max(240).describe("One concise sentence."),
});

export const categorizationSchema = z.object({
  items: z.array(categorizedBookmarkSchema),
});

export type FolderSuggestion = z.infer<typeof folderSuggestionSchema>;
export type CategorizedBookmark = z.infer<typeof categorizedBookmarkSchema>;
export type CategorizationResult = z.infer<typeof categorizationSchema>;

/** Body accepted by POST /api/ai/categorize. */
export const categorizeRequestSchema = z.object({
  bookmarkIds: z.array(z.string().uuid()).min(1).max(120),
});

/** Body accepted by POST /api/ai/brief. */
export const briefRequestSchema = z
  .object({
    folderId: z.string().uuid().nullish(),
    bookmarkIds: z.array(z.string().uuid()).max(200).optional(),
    save: z.boolean().optional().default(false),
    title: z.string().min(1).max(120).optional(),
  })
  .refine((value) => Boolean(value.folderId) || (value.bookmarkIds?.length ?? 0) > 0, {
    message: "Provide either folderId or bookmarkIds.",
  });

/** Body accepted by POST /api/briefs (persisting a generated brief). */
export const saveBriefSchema = z.object({
  title: z.string().min(1).max(120),
  contentMd: z.string().min(1).max(200_000),
  folderId: z.string().uuid().nullish(),
  bookmarkCount: z.number().int().min(0).max(10_000).optional().default(0),
});
