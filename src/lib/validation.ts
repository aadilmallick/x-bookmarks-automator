import { z } from "zod";

/**
 * Request validation for every mutating endpoint.
 *
 * Two rules:
 *  - `id` values are always parsed as UUIDs before they touch PostgREST, so a
 *    crafted string cannot alter the query shape.
 *  - Optional-update schemas reject an empty object, because a PATCH that
 *    changes nothing is almost always a client bug.
 */

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

const hexColor = z
  .string()
  .regex(HEX_COLOR_PATTERN, "Use a 6-digit hex color such as #6366f1");

export const uuidSchema = z.string().uuid("Expected a UUID");

// ---------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------

export const folderCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  color: hexColor.default("#6366f1"),
  icon: z.string().trim().min(1).max(40).default("folder"),
  parentId: uuidSchema.nullish(),
  aiDescription: z.string().trim().max(200).nullish(),
  connectionId: uuidSchema.nullish(),
});

export const folderUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    color: hexColor.optional(),
    icon: z.string().trim().min(1).max(40).optional(),
    parentId: uuidSchema.nullable().optional(),
    aiDescription: z.string().trim().max(200).nullable().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export const tagCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(40),
  color: hexColor.default("#0ea5e9"),
});

export const tagUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    color: hexColor.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

export const tagMergeSchema = z.object({
  sourceTagIds: z.array(uuidSchema).min(1).max(20),
  targetTagId: uuidSchema,
});

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export const quadrantSchema = z.enum(["do_now", "schedule", "delegate", "archive"]);

export const bookmarkUpdateSchema = z
  .object({
    folderId: uuidSchema.nullable().optional(),
    isRead: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    quadrant: quadrantSchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

export const bookmarkBulkSchema = z
  .object({
    ids: z.array(uuidSchema).min(1).max(200),
    folderId: uuidSchema.nullable().optional(),
    addTagIds: z.array(uuidSchema).max(20).optional(),
    removeTagIds: z.array(uuidSchema).max(20).optional(),
    isArchived: z.boolean().optional(),
    isRead: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

/** A tolerant item shape: X's own export has changed shape three times. */
export const importSchema = z.object({
  connectionId: uuidSchema,
  bookmarks: z.array(z.record(z.string(), z.unknown())).min(1).max(5000),
});

// ---------------------------------------------------------------------------
// X connections
// ---------------------------------------------------------------------------

export const byoInitSchema = z.object({
  clientId: z.string().trim().min(10, "Client id looks too short").max(200),
  clientSecret: z.string().trim().min(10, "Client secret looks too short").max(400),
});

export const syncRequestSchema = z.object({
  full: z.boolean().optional().default(false),
});

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

/**
 * Body accepted by POST /api/ai/jobs.
 *
 * A scope is either an explicit selection, a folder, or a smart view. The route
 * resolves it against the caller's rows; the ids here are only a starting point.
 */
export const aiJobRequestSchema = z.object({
  kind: z.enum(["auto-sort", "auto-tag"]),
  bookmarkIds: z.array(uuidSchema).min(1).max(400).optional(),
  folderId: uuidSchema.nullable().optional(),
  view: z.enum(["all", "inbox", "unread", "links", "archived", "matrix"]).optional(),
  instruction: z.string().trim().max(500).nullish(),
  /** Compute the plan and preview it; write nothing. */
  dryRun: z.boolean().optional().default(false),
});

/** Body accepted by PATCH /api/profile (AI preferences only). */
export const profilePreferencesSchema = z
  .object({
    aiEnabled: z.boolean().optional(),
    autoOrganizeAfterSync: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Provide at least one preference to update");

/**
 * Body accepted by POST /api/ai/chat.
 *
 * `messages` is the AG-UI UI-message array produced by `useChat`. We validate
 * the envelope here (shape, size) and leave per-part validation to the chat
 * engine, which already rejects unknown part types.
 */
export const aiChatRequestSchema = z.object({
  threadId: z.string().trim().min(1).max(120),
  messages: z.array(z.record(z.string(), z.unknown())).min(1).max(100),
  forwardedProps: z.record(z.string(), z.unknown()).optional(),
});

// ---------------------------------------------------------------------------
// Query helpers
// ---------------------------------------------------------------------------

export const bookmarkViewSchema = z
  .enum(["all", "inbox", "unread", "links", "archived", "matrix"])
  .catch("all");

export const bookmarkQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  connectionId: uuidSchema.optional(),
  folderId: uuidSchema.optional(),
  tagId: uuidSchema.optional(),
  view: bookmarkViewSchema.default("all"),
  /** `curriculum` orders a folder by the AI's learning path instead of recency. */
  sort: z.enum(["recent", "curriculum"]).optional().default("recent"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
