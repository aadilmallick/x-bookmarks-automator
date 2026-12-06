import { z } from "zod";

/**
 * Structured-output contracts for the AI features.
 *
 * The per-bookmark categorization contract that used to live here was retired:
 * auto-sort and auto-tag are now the only write paths (see DOCS/codebase/ai.md
 * §8), and their contracts live next to their code (`plan.ts`, `tagger.ts`).
 * What remains is the brief request and the persisted-brief body.
 */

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
