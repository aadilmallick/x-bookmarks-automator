# AI layer

MarkVault has two AI features:

1. **Triage** — for each saved bookmark: pick an existing folder (or propose one),
   apply 2–4 tags, assign an Eisenhower quadrant, and write a one-sentence
   summary.
2. **Briefs** — synthesize a folder or selection into a Markdown reading brief.

Both go through the **Vercel AI Gateway** using the **AI SDK 7** package `ai`.

Code: `src/lib/ai/schema.ts`, `src/lib/ai/prompt.ts`,
`src/lib/ai/categorize.ts`, `src/lib/ai/brief.ts`.

---

## 1. AI SDK 7 specifics

AI SDK 7 changed three things this codebase depends on:

| Change | Consequence |
| --- | --- |
| `generateObject` / `streamObject` deprecated | Structured output now goes through `generateText` / `streamText` with `output: Output.object({ schema })`. |
| `result.experimental_output` removed | Read `result.output`. |
| `system` option renamed to `instructions` | Every call in `src/lib/ai/**` passes `instructions:`, not `system:`. |

```ts
import { generateText, Output } from "ai";

const result = await generateText({
  model: aiModelId(),
  instructions: CATEGORIZE_INSTRUCTIONS,
  prompt,
  output: Output.object({ schema: categorizationSchema }),
  temperature: 0.2,
});
return result.output ?? null;
```

`model` is a plain `"provider/model"` string. The SDK routes it through the AI
Gateway when `AI_GATEWAY_API_KEY` is set (or automatically on Vercel via OIDC),
which is why no provider package is imported anywhere.

---

## 2. Model selection

```ts
// src/lib/env.ts
export const DEFAULT_AI_MODEL = "stealth/tinsel-alpha";
export function aiModelId(): string {
  return optionalEnv("AI_GATEWAY_MODEL") ?? DEFAULT_AI_MODEL;
}
```

| Environment | Model | Reason |
| --- | --- | --- |
| Local dev / CI | `stealth/tinsel-alpha` (default) or `nvidia/nemotron-3.5-lightning-free` | Zero marginal cost; exercises the identical code path |
| Production | A paid model id set in `AI_GATEWAY_MODEL` | Better instruction-following on structured output |

One env var, no code change. Because the SDK validates against the Zod schema,
swapping models cannot corrupt the database.

### Structured output vs free models

The two free models are not equivalent. Measured against the Gateway:

| Model | `Output.object` (responseFormat) | Plain text JSON |
| --- | --- | --- |
| `stealth/tinsel-alpha` | Supported — returns a validated object | Supported |
| `nvidia/nemotron-3.5-lightning-free` | **Rejected** (`The feature "responseFormat" is not supported`) | Supported |

`tinsel-alpha` is therefore the default. `generateCategorization` treats a
structured-output failure as expected rather than fatal: it logs, then retries
once in plain-text mode with `JSON_OUTPUT_CONTRACT` appended, extracts the object
with `extractJsonObject` (`src/lib/ai/json.ts`), and validates it with the same
Zod schema. Both models produce working triage; nemotron just costs one extra
round trip. If both attempts fail, the bookmarks stay in the Inbox and the chunk
is counted in `failedChunks`.

---

## 3. The categorization schema

```ts
export const categorizedBookmarkSchema = z.object({
  bookmarkId: z.string().min(1),
  existingFolderId: z.string().nullable(),
  suggestedNewFolder: folderSuggestionSchema.nullable(),
  tags: z.array(z.string().min(1).max(40)).min(1).max(4),
  eisenhowerQuadrant: z.enum(["do_now", "schedule", "delegate", "archive"]),
  summary: z.string().min(1).max(240),
});
export const categorizationSchema = z.object({ items: z.array(categorizedBookmarkSchema) });
```

Design rules, each with a reason:

- **Every field required, `nullable()` instead of `optional()`.** Provider
  structured-output modes (OpenAI strict, strict JSON schema) reject optional
  properties; a schema with `.optional()` silently fails at request time on some
  providers.
- **Closed enum for the quadrant.** The database has a matching `check`
  constraint; a hallucinated value fails in the schema first.
- **`#rrggbb` regex on the folder colour.** Prevents arbitrary strings reaching
  the CSS layer.
- **Bounds everywhere** (60/200/40/240). Model output is untrusted; lengths are
  enforced before writing.
- **`existingFolderId` and `suggestedNewFolder` are both nullable and both
  present**, so the model must make an explicit choice rather than omit a key.

---

## 4. Prompt construction

```ts
export const UNTRUSTED_OPEN = "<untrusted_tweet_content>";
export const UNTRUSTED_CLOSE = "</untrusted_tweet_content>";
const MAX_TWEET_CHARS = 700;
```

The user prompt is assembled in a fixed order:

1. The user's existing folders as `{id, name, description}` JSON — the taxonomy
   the model should prefer.
2. Existing tag names (first 200).
3. The bookmarks as JSON inside the untrusted delimiters, each with only `id`,
   `author`, `text` (≤ 700 chars), and up to 5 `links`.

Two properties matter:

- **The taxonomy precedes the untrusted block**, so "prefer these folders" is
  established before any attacker-controlled text appears.
- **The payload is shapeless on purpose.** There is no field where a tweet could
  impersonate an instruction, a tool call, or another folder id.

`CATEGORIZE_INSTRUCTIONS` states the untrusted-data rule explicitly, requires
kebab-case tags, forbids hashtags/emoji/author names, and demands exactly one item
per input id.

---

## 5. The triage pipeline

```
categorizeBookmarks(bookmarkIds, { supabase, userId, generate })
  1. select bookmarks where id in (ids) AND user_id = userId     ← ownership
  2. skipped += requested - owned
  3. select folders (id, name, ai_description) and tags (name)
  4. build folderIdBySlug map + knownFolderIds set
  5. for each chunk of 12:
        result = generate({ instructions, prompt })
        null/throw → failedChunks++, continue
        for each item:
            if item.bookmarkId ∉ chunk            → ignore
            folderId = owned existingFolderId
                     ?? existing folder by slug
                     ?? insert new folder (slug dedupe)
            tags = normalizeTagList(item.tags, 1, 4)
            update bookmarks set folder_id, ai_summary, eisenhower_quadrant
            replace bookmark_tags
  6. return { processed, foldersCreated, tagsApplied, skipped, failedChunks }
```

### Chunking: 12 bookmarks

```ts
export const CATEGORIZE_CHUNK_SIZE = 12;
```

- Small enough that one malformed response loses at most 12 bookmarks of work.
- Large enough that the folder taxonomy (sent with every chunk) is amortised.
- Bounded completion time, so a request does not hit a platform timeout.

The trade-off is that taxonomy is re-sent per chunk — token cost grows linearly
with the number of chunks. That is acceptable at 12 and would need revisiting
above ~20.

### Taxonomy preference

The prompt lists existing folders first, and the pipeline encodes the same
preference structurally:

```ts
if (item.existingFolderId && knownFolderIds.has(item.existingFolderId)) {
  folderId = item.existingFolderId;
} else if (item.suggestedNewFolder) {
  const slug = safeSlug(name, "ai-folder");
  folderId = folderIdBySlug.get(slug) ?? /* insert */;
}
```

Slug lookup means two chunks that both invent "Machine Learning" produce one
folder, not two — even if the model returns different capitalisation.

### The three guards on model output

| Guard | Prevents | Code |
| --- | --- | --- |
| `ownIds.has(item.bookmarkId)` | The model filing a bookmark that was not in this chunk (including another user's) | `categorize.ts` |
| `knownFolderIds.has(item.existingFolderId)` | Filing into a folder id it invented or saw elsewhere | `categorize.ts` |
| `normalizeTagList(…, 1, 4)` | Tag spam, duplicates, non-slug characters, >4 tags | `src/lib/slug.ts` |

All writes then go through the **user-scoped** client, so RLS is a fourth layer.

### Idempotency

Re-running triage on the same bookmarks is safe: the bookmark update overwrites
the same fields, tags are `upsert` on `(user_id, slug)`, and `bookmark_tags` is
deleted then re-inserted for that bookmark. Running it twice does not create
duplicate folders or duplicate tag links.

---

## 6. Failure handling

```ts
try {
  const result = await generateText({ ... });
  return result.output ?? null;
} catch (error) {
  console.error("[ai/categorize] generation failed", error instanceof Error ? error.message : error);
  return null;
}
```

| Failure | Behaviour | User-visible result |
| --- | --- | --- |
| `NoOutputGeneratedError` (model produced no structured output) | Caught, returns `null` | Chunk counted in `failedChunks`; bookmarks stay in the Inbox |
| Zod validation failure | Thrown inside the SDK, caught | Same |
| Provider 429/5xx | Caught | Same |
| Rate limit/timeout | Caught | Same |

The important property: **a failed chunk never partially applies.** `generate`
resolves to a whole `CategorizationResult` or `null`; the write loop only runs on
a non-null result. There is no half-applied chunk to reason about.

`failedChunks > 0` is returned to the caller so the UI can tell the user "8
bookmarks could not be triaged; try again" instead of silently doing nothing.

---

## 7. Briefs

Two entry points share one prompt and one source loader:

| Function | SDK call | Use |
| --- | --- | --- |
| `streamBrief(source)` | `streamText` | Live typing effect in the brief panel |
| `renderBriefMarkdown(source)` | `generateText` | "Save to Docs" — needs the complete string before storing |

`POST /api/ai/brief` selects between them with its `save` flag: `save: false`
(the default) returns `result.toTextStreamResponse()` as `text/plain`, while
`save: true` renders the whole document, persists it through `saveBrief()`, and
returns `201 { brief }`.

`loadBriefSource()` resolves the bookmarks:

```ts
let query = supabase.from("bookmarks")
  .select("full_text, author_handle, external_urls, tweet_created_at, ai_summary")
  .eq("user_id", userId)
  .eq("is_archived", false)
  .order("created_at", { ascending: false })
  .limit(120);
if (folderId)     query = query.eq("folder_id", folderId);
if (bookmarkIds)  query = query.in("id", bookmarkIds);
```

- Always `.eq("user_id", …)` — a folder id from the client is verified with a
  separate `.eq("user_id", …)` lookup before use.
- Hard cap of 120 bookmarks: a brief over the whole vault would be a very large
  prompt with no proportionate value.
- `BRIEF_INSTRUCTIONS` fixes the document shape (H1, executive summary, H2
  sections, key takeaways, "Next actions" checklist) and forbids inventing facts.

Saved briefs land in `briefs.content_md` (and optionally `doc-exports` Storage).
The `briefs` table has no update policy: briefs are immutable once written.

---

## 8. Exports (not AI, same module)

`src/lib/ai/brief.ts` also holds the three export renderers, because they share
the bookmark shape:

| Function | Format | Notes |
| --- | --- | --- |
| `bookmarksToObsidianMarkdown` | Markdown + YAML frontmatter | Grouped by folder name, `### @handle` per bookmark, tweet URL, saved date, quadrant |
| `bookmarksToCsv` | RFC-4180 CSV | Every field quoted, `"` doubled |
| `bookmarksToJson` | JSON | `{app, version, exported_at, count, bookmarks[]}`; strips `user_id` |

These are pure functions, which makes them cheap to unit test and safe to reuse
in a Server Component.

---

## 9. Cost control

| Lever | Value | Effect |
| --- | --- | --- |
| Pro-only gate | `PLAN_LIMITS.*.aiCategorize` | Free users never trigger a model call |
| Chunk size | 12 | Bounded blast radius per call |
| Tweet truncation | 700 chars | Long threads cannot blow up the prompt |
| Links per bookmark | 5 | Bounded |
| Brief cap | 120 bookmarks | Bounded document generation |
| Suggestion caps | 4 tags, 1 folder | Bounded writes |
| `temperature` | 0.2 triage / 0.4 brief | Determinism where it matters |

There is no token-count accounting and no per-user AI quota beyond "must be Pro".
That is the main cost gap: a Pro user can call triage repeatedly on the same 120
bookmarks. Idempotency keeps the data correct, but each call still costs tokens.
A daily counter on `profiles` would close this; see
[security.md §8](./security.md#8-known-gaps).

---

## Cross-references

- Prompt-injection threat model → [security.md](./security.md#6-prompt-injection)
- Where briefs are stored → [database.md](./database.md)
- Route contracts → [api.md](./api.md)
