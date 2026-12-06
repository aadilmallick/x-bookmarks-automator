# API

The browser talks to MarkVault through same-origin route handlers under
`src/app/api/**`. No route is public: every one requires a session except the
OAuth callback (which carries its own encrypted state cookie) and the Stripe
webhook (which carries a signature).

Every claim below was checked against the handler in `src/app/api/**`. Request
schemas live in [`src/lib/validation.ts`](../../src/lib/validation.ts) (CRUD) and
[`src/lib/ai/schema.ts`](../../src/lib/ai/schema.ts) (AI).

---

## 1. Conventions

Every handler shares the same envelope and the same gates.

### Gates, in order

| Gate | Helper | Failure |
| --- | --- | --- |
| Verified user | `getAuthContext()` → `supabase.auth.getUser()` | `401 {"error":"…"}` |
| Same origin (mutations) | `isSameOriginRequest(request)` | `403 {"error":"Cross-origin request rejected."}` |
| Body schema | `parseBody(request, schema)` | `400` invalid JSON, `422` schema issues |
| Plan gate (AI) | `isActiveSubscription(profile)` | `402` with an upgrade message |

The same-origin check is skipped on `GET`, on the webhook (signature instead),
and on OAuth redirects (a full-page navigation has no `Origin` header on the
first hop).

### Response envelope

```ts
// error
{ "error": string, "details"?: unknown }

// success — shape varies per route, never wrapped in { data }
{ ... }
```

Headers on both: `Cache-Control: no-store`.

`422` bodies carry Zod issues:

```json
{
  "error": "Invalid request body.",
  "details": [{ "path": "bookmarkIds.0", "message": "Invalid UUID" }]
}
```

### Status codes

| Code | Meaning in this API |
| --- | --- |
| 200 | Success |
| 201 | Created (folders, tags, briefs, saved brief, import) |
| 302 | OAuth start/callback redirects, post-login redirects |
| 400 | Body is not valid JSON; missing or invalid webhook signature; missing media path |
| 401 | No verified session |
| 402 | Plan does not include the feature (AI triage/briefs, sync cap) |
| 403 | Cross-origin mutation, or a media path outside the caller's prefix |
| 404 | Not found **or** not owned (never distinguish the two) |
| 409 | Unique conflict (tag rename), portal without a customer, folder slug exhausted |
| 422 | Body/query failed validation, or a referenced folder/connection is not owned |
| 500 | Unexpected server/DB error (webhook uses this to trigger a Stripe retry) |
| 502 | Upstream X API or Stripe failure, or unexpected AI failure |

---

## 2. Endpoint index

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/profile` | user | Profile, usage counters, plan limits |
| GET | `/api/bookmarks` | user | List/filter/search bookmarks |
| PATCH | `/api/bookmarks/:id` | user | Update one bookmark |
| DELETE | `/api/bookmarks/:id` | user | Delete one bookmark + its media |
| PATCH | `/api/bookmarks/bulk` | user | Bulk file/tag/archive |
| GET | `/api/bookmarks/export` | user | Download Markdown/JSON/CSV |
| POST | `/api/bookmarks/import` | user | Backfill from an export file |
| GET | `/api/folders` | user | List folders |
| POST | `/api/folders` | user | Create folder |
| PATCH | `/api/folders/:id` | user | Rename/recolour/re-parent |
| DELETE | `/api/folders/:id` | user | Delete folder |
| GET | `/api/tags` | user | List tags |
| POST | `/api/tags` | user | Create (or reuse) a tag |
| PATCH | `/api/tags/:id` | user | Rename/recolour |
| DELETE | `/api/tags/:id` | user | Delete tag |
| POST | `/api/tags/merge` | user | Merge tags into one |
| GET | `/api/x/connections` | user | List connected accounts |
| DELETE | `/api/x/connections/:id` | user | Disconnect + revoke |
| POST | `/api/x/connections/:id/sync` | user | Run a sync |
| POST | `/api/x/connections/byo/init` | user | Stage BYO OAuth credentials |
| GET | `/api/x/oauth/start` | user | Start platform/BYO OAuth |
| GET | `/api/x/oauth/callback` | state cookie | Finish OAuth |
| GET | `/api/media/url` | user | Signed URL for archived media |
| POST | `/api/ai/categorize` | Pro | AI triage |
| POST | `/api/ai/brief` | Pro | Stream (or save) a Markdown brief |
| GET | `/api/briefs` | user | List saved briefs |
| POST | `/api/briefs` | user | Save a brief |
| DELETE | `/api/briefs/:id` | user | Delete a brief |
| POST | `/api/stripe/checkout` | user | Create a Checkout Session |
| POST | `/api/stripe/portal` | user | Create a Billing Portal Session |
| POST | `/api/stripe/webhook` | signature | Sync subscription state |

---

## 3. Profile

### `GET /api/profile`

`{ profile, usage, limits }`:

```ts
{
  profile: Profile;                       // synthesised free profile if the row is missing
  usage: { connections: number; bookmarks: number };
  limits: {
    maxConnections: number | null;        // null = unlimited
    maxBookmarksStored: number | null;
    maxBookmarksPerSync: number | null;
    aiCategorize: boolean;
  };
}
```

`Infinity` is serialised as `null` because JSON cannot represent it. A missing
`profiles` row is not an error: the trigger normally creates it, but the route
falls back to a free profile so the dashboard never 500s on a brand-new signup.

---

## 4. Bookmarks

### 4.1 `GET /api/bookmarks`

The dashboard's list query. Validated by `bookmarkQuerySchema`.

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `q` | string, ≤200 | — | `textSearch("fts", q, { type: "websearch" })` |
| `connectionId` | uuid | — | One X account |
| `folderId` | uuid | — | One folder |
| `tagId` | uuid | — | One tag (pre-resolved through `bookmark_tags`) |
| `view` | enum | `all` | Unknown values fall back to `all` (`.catch`) |
| `limit` | int 1–200 | **50** | The client always sends `100` |
| `offset` | int 0–100000 | 0 | Pagination |

`view` semantics (applied before the optional filters):

| View | Predicate |
| --- | --- |
| `inbox` | `is_archived = false and folder_id is null` |
| `unread` | `is_archived = false and is_read = false` |
| `links` | `is_archived = false and has_links = true` (generated column, §0002) |
| `archived` | `is_archived = true` |
| `matrix` | `is_archived = false and eisenhower_quadrant is not null` |
| `all` | no predicate — **includes archived rows** |

`tagId` is resolved with a first query against `bookmark_tags`; an empty result
short-circuits to `200 { bookmarks: [], total: 0 }` rather than sending `.in([])`
to PostgREST.

Response:

```ts
{
  bookmarks: BookmarkWithRelations[]; // Bookmark + tags[] + connection{id,x_username,avatar_url}
  total: number;                      // exact count before limit/offset
  limit: number;
  offset: number;
}
```

Errors: `401`, `422` for an invalid query (bad uuid, `limit=0`, …).

Side effects: none.

### 4.2 `PATCH /api/bookmarks/:id`

Validated by `bookmarkUpdateSchema` (at least one field required):

```ts
{
  folderId?: string | null;   // null = back to Inbox
  isRead?: boolean;
  isArchived?: boolean;
  quadrant?: "do_now" | "schedule" | "delegate" | "archive" | null;
}
```

A non-null `folderId` is checked against the caller's folders first (`422` if it
is not theirs). The row is updated, then re-read through the joined select, so the
response is directly mergeable into optimistic state:

```ts
{ bookmark: BookmarkWithRelations }
```

Errors: `404` when the id is not the caller's, `422` for a bad quadrant or a
foreign folder.

Side effects: `updated_at` via trigger; `fts` is recomputed automatically because
the generated column includes `ai_summary` (this route does not change it).

### 4.3 `DELETE /api/bookmarks/:id`

`{ ok: true }`. The row is deleted, then `deleteTweetMedia()` removes everything
under `bookmark-media/{userId}/{tweetId}/`; storage cleanup is best-effort and
never fails the request.

Errors: `404` not owned, `500` DB failure.

### 4.4 `PATCH /api/bookmarks/bulk`

Validated by `bookmarkBulkSchema`:

```ts
{
  ids: string[];             // 1..200 uuids
  folderId?: string | null;
  addTagIds?: string[];      // ≤20
  removeTagIds?: string[];   // ≤20
  isArchived?: boolean;
  isRead?: boolean;
}
```

Response: `{ updated: number }` — the count of **owned** rows touched.

Ownership handling is deliberate: the route first selects the owned subset of
`ids`. If that subset is empty it returns `404 "No matching bookmarks."`;
otherwise it updates only the owned rows and reports how many. `addTagIds` is
filtered against the caller's tags before the join-table upsert, and
`removeTagIds` is a direct delete on `(bookmark_id in ids, tag_id in …)`.

Used by the bulk bar, by `1`–`9` quick-file (single-id bulk call), and by the
inline tag toggle (`addTagIds`/`removeTagIds` with one id).

Errors: `401`, `403`, `404`, `422` (including a foreign `folderId`), `500`.

### 4.5 `GET /api/bookmarks/export`

| Query | Values | Notes |
| --- | --- | --- |
| `format` | `md` (default), `json`, `csv` | Anything else → `422` |
| `ids` | comma-separated uuids | Each validated; invalid → `422` |
| `folderId` | uuid | Export one folder |

Caps at 2000 rows, newest first. The body is produced by
`bookmarksToObsidianMarkdown`, `bookmarksToCsv`, or `bookmarksToJson` in
`src/lib/ai/brief.ts`.

Response is a download, not JSON:

```
Content-Type: text/markdown; charset=utf-8 | application/json | text/csv
Content-Disposition: attachment; filename="markvault-export-YYYY-MM-DD.md"
Cache-Control: no-store
```

An empty result is `404 {"error":"Nothing to export yet."}`. The client opens it
with `window.location.assign(url)`, so the route must work as a plain navigation.

### 4.6 `POST /api/bookmarks/import`

Validated by `importSchema`:

```ts
{
  connectionId: string;                        // uuid, must be owned
  bookmarks: Record<string, unknown>[];        // 1..5000 tolerant records
}
```

The target connection is verified first (`422` if it is not the caller's). Each
record is normalised through alias lists (`id|id_str|tweet_id|rest_id`,
`full_text|text|content`, `screen_name|handle|username`, nested `user`/`author`,
`created_at|timestamp`, `entities.urls[]`) — X's export format has changed more
than once, so unusable records are skipped rather than failing the batch. Tweet
ids must be numeric.

Rows are upserted on `(connection_id, x_tweet_id)` with `ignoreDuplicates`, so
importing the same file twice is harmless.

Response `201`:

```ts
{ imported: number; skipped: number }
```

Errors: `401`, `403`, `422` when the connection is foreign or no record looked
like a bookmark, `500` on a DB failure.

---

## 5. Folders

### `GET /api/folders`

`{ folders: Folder[] }`, ordered by `sort_order` then `name`.

### `POST /api/folders`

`folderCreateSchema`:

```ts
{
  name: string;                    // 1..80, trimmed
  color?: string;                  // #rrggbb, default #6366f1
  icon?: string;                   // default "folder"
  parentId?: string | null;        // must be owned
  aiDescription?: string | null;   // ≤200
  connectionId?: string | null;    // must be owned
}
```

Response `201`: `{ folder: Folder }`.

Server-side responsibilities:

- `slug = safeSlug(name, "folder")`. On `23505` the handler retries with
  `-2` … `-6` suffixes, so creating "Research" twice yields `research-2` rather
  than an error. `409` is returned only if all six attempts collide.
- A foreign `parentId` or `connectionId` is `422`, because RLS does not validate
  foreign-key targets.
- `user_id` always comes from the session, never the body.

Errors: `401`, `403`, `409`, `422`, `500`.

### `PATCH /api/folders/:id`

`folderUpdateSchema` (at least one field):

```ts
{
  name?: string; color?: string; icon?: string;
  parentId?: string | null; aiDescription?: string | null; sortOrder?: number;
}
```

Response: `{ folder: Folder }`.

- Setting `parentId` to the folder's own id is `422`.
- A renaming does **not** recompute `slug`; the slug stays stable so links and AI
  dedupe keys do not drift. Change the slug with a migration if you ever need to.
- A foreign parent is `422`; a missing folder is `404`.

### `DELETE /api/folders/:id`

Response: `{ ok: true }`.

Side effects: child folders cascade (`parent_id on delete cascade`);
`bookmarks.folder_id` becomes `null` (`on delete set null`), so those cards
return to the Inbox — which is exactly what the UI toast says.

Errors: `404` not owned, `500`.

---

## 6. Tags

### `GET /api/tags`
`{ tags: Tag[] }` ordered by name.

### `POST /api/tags`

`tagCreateSchema`: `{ name: string; color?: string }`. Response `201 { tag: Tag }`.

The slug comes from `normalizeTag(name)` and the write is an **upsert** on
`(user_id, slug)`, so re-creating "AI tools" returns the existing row instead of
`409`. An input that normalises to an empty slug is `422`.

### `PATCH /api/tags/:id`

`tagUpdateSchema`: `{ name?: string; color?: string }` → `{ tag: Tag }`.

A rename recomputes both `name` (title-cased from the slug) and `slug`; a slug
collision is `409 "You already have a tag with that name."`. `404` if not owned.

### `DELETE /api/tags/:id`

`{ ok: true }`. `bookmark_tags` rows cascade, so the tag disappears from every
card. `404` if not owned.

### `POST /api/tags/merge`

`tagMergeSchema`: `{ sourceTagIds: string[]; targetTagId: string }` (1–20
sources).

Order matters and is enforced: re-link first, delete second. The handler

1. verifies the target is owned (`404`),
2. filters the target out of the sources — if nothing remains, `422`,
3. resolves the owned sources (`404` if none),
4. collects distinct `bookmark_id`s linked to those sources,
5. upserts them onto the target (`on conflict do nothing`),
6. deletes the source tags.

Response: `{ merged: number }` — the number of bookmark links re-pointed, which
is what the toast reports.

---

## 7. X connections

### `GET /api/x/connections`
`{ connections: XConnection[] }` for the caller, oldest first.

### `DELETE /api/x/connections/:id`
`{ ok: true }`. `404` if not owned.

Side effects: a best-effort `revokeXToken()` against X (wrapped in try/catch and
never allowed to block), then the row delete, which cascades `bookmarks`, the
vault row, and any folder scoped to that connection.

### `POST /api/x/connections/:id/sync`

`syncRequestSchema`: `{ full?: boolean }` (default `false`). `maxDuration = 60`.

Response:

```ts
{
  result: {
    inserted: number;
    scanned: number;
    pages: number;
    stoppedReason: "complete" | "cap_reached" | "incremental_stop";
    nextCursor: string | null;
  };
}
```

`SyncError.code` maps to HTTP status in the handler:

| Code | Status | When |
| --- | --- | --- |
| `not_found` | 404 | Connection not owned |
| `no_credentials` | 404 | Vault row missing |
| `plan_limit` | **402** | Free tier's stored cap is reached |
| `x_api` | 502 | DB failure inside the engine |
| anything else | 502 | X API failure after the one retry (401/429/5xx) |

Side effects: `sync_status` transitions `syncing` → `idle`/`error`;
`last_synced_at`, `sync_cursor`, `last_error` (500 chars) are written; bookmarks
are upserted; media is archived for Pro accounts; a rotated refresh token is
persisted before the next page is read.

### `POST /api/x/connections/byo/init`

`byoInitSchema`:

```ts
{ clientId: string; clientSecret: string }   // both 10..200/400 chars
```

Response: `{ redirectUrl: "/api/x/oauth/start?mode=byo" }`.

Side effects: sets the encrypted `mv_byo_pending` cookie (10 minutes, `httpOnly`,
`sameSite=lax`, `path=/api/x`). The secret never reaches the database here.

Errors: `401`, `403`, `422`.

### `GET /api/x/oauth/start`

Query: `mode=platform|byo`.

Success: `302` to `https://x.com/i/oauth2/authorize` with `response_type=code`,
`client_id`, `redirect_uri`, `scope`, `state`, `code_challenge`,
`code_challenge_method=S256`.

Failures are redirects, because this is a browser navigation:

| Situation | Result |
| --- | --- |
| No session | `302 /login?next=/dashboard` |
| `mode=platform` and the platform app is unconfigured | `302 /dashboard?error=X sign-in is not configured…` |
| `mode=byo` and the pending cookie is missing/expired/malformed | `302 /dashboard?error=<reconnect message>` |

Side effects: sets the encrypted `mv_x_oauth_state` cookie and deletes
`mv_byo_pending`.

### `GET /api/x/oauth/callback`

Query: `code`, `state` (or `error` from X).

Steps: verified session → decrypt the state cookie → constant-time compare →
exchange the code at X (Basic auth for confidential clients) → `/2/users/me` →
plan gate (free accounts may hold exactly one connection) → upsert
`x_connections` on `(user_id, x_user_id)` → encrypt and persist the vault row.

Response: `302 /dashboard?connected=@handle`, or
`302 /dashboard?error=…` with a human message for: `error` from X, missing
`code`/`state`, expired cookie, state mismatch, connection limit, upsert failure,
`XOAuthError`, or any unexpected exception.

Never JSON: the browser is navigating. The state cookie is cleared on every
outcome.

---

## 8. Media

### `GET /api/media/url?path={storagePath}`

Response: `{ url: string }` — a signed URL for an object in the private
`bookmark-media` bucket (10-minute default, `signedMediaUrl()`).

Authorisation is a prefix check on the path **before** signing:

```ts
if (!path.startsWith(`${auth.user.id}/`) || path.includes("..")) {
  return jsonError("You do not have access to that file.", 403);
}
```

Errors: `400` missing `path`, `401` no session, `403` foreign prefix or `..`,
`404` signing failure (missing object).

The bucket name is fixed in code; the query cannot select another bucket.

---

## 9. AI

Every AI route is gated in the same order: **same origin → signed in (`401`) →
AI opt-out (`403`) → Pro (`402`) → validation (`422`) → spend guard (`409` /
`429`)**. The opt-out (`profiles.ai_enabled`) is checked here, not only in the
UI, so a crafted request cannot reach the model.

### `POST /api/ai/jobs`

Starts a durable auto-sort or auto-tag run. `maxDuration = 60`; the work happens
in a Vercel Workflow, so the response returns as soon as the row exists.

`aiJobRequestSchema`:

```ts
{
  kind: "auto-sort" | "auto-tag";
  bookmarkIds?: string[];              // 1..400 uuids, re-resolved by ownership
  folderId?: string | null;
  view?: "all" | "inbox" | "unread" | "links" | "archived" | "matrix";
  instruction?: string | null;         // <= 500 chars
  dryRun?: boolean;                    // default false: preview only
}
```

`202 { job: AiJob, totalItems: number }`.

Errors: `400`/`422` validation, `401`, `402` not Pro, `403` AI turned off,
`404` empty scope, **`409`** another run is queued or running (`details.jobId`
names it), **`429`** daily job or bookmark budget spent, `503` runner
unavailable.

### `GET /api/ai/jobs`

`{ jobs: AiJob[], recent: AiJob[] }` — the caller's queued/running runs (newest
first, at most 5) and their newest 3 jobs of any status. `jobs` reattaches a live
card after a reload or when the chat tool starts a run; `recent` is what brings
back a preview that finished while the tab was closed — `pickResumablePreview`
accepts only a succeeded dry run that is not undone, applied or stale.

### `GET /api/ai/jobs/:id?wait=0`

Long poll on one row. Holds for up to 12 s, re-reading every 600 ms, and answers
as soon as `updated_at` changes. `wait=0` returns immediately (cancel settle
loop, tests). `{ job: AiJob, done: boolean }`; `404` if not owned.

### `POST /api/ai/jobs/:id/cancel`

Writes the terminal `canceled` status immediately and logs it; the workflow stops
at its next step boundary and finalises the real counts. `{ ok: true }`, `404` if
not owned. Coöperative by design — an in-flight batch finishes, so the vault
never holds a half-applied batch.

### `POST /api/ai/jobs/:id/apply`

Replays a dry run's **stored** scope, **stored plan** and — for auto-sort — the
**per-bookmark choices it made**, so Apply creates the folders the preview listed
and files each bookmark where the preview showed it. `loadJobStep` re-validates
the plan with `coercePlan` and the choices with `readAssignments`;
`planStep` returns the approved plan and `routeStep` replays the choices, so the
apply makes **no model calls** (`timing.calls = 0`) and its folders, counts and
samples match the preview. Choices are stored by folder slug, because a planned
folder has no id until the apply creates it. Auto-tag previews carry neither a
plan nor choices — each batch proposes and assigns its own tags — so their apply
re-runs the batches over the same ids.

A preview that lost a decision to a flaky call still replays: `splitReplay`
divides each batch into the stored decisions and the gaps, and `routeStep` asks
the model only about the gaps, so `timing.calls = 0` holds whenever there were
none.

`409` when the job was not a preview, has no bookmarks, was undone, **was already
applied** (`details.jobId` names the run that applied it), or is **older than
`PREVIEW_MAX_AGE_HOURS`** (24, message asks for a fresh preview). Otherwise
`202 { job, appliedPreviewId, totalItems }` with the usual `409`/`429`/`503`
spend-guard errors — except that a replay makes no model call: its `429` can only
be the daily *run* limit, and neither the bookmark allowance nor the usage count
charges it (`result.chargedItems = 0`).

### `POST /api/ai/jobs/:id/undo`

Restores what a finished run changed: bookmark `folder_id` / `ai_level` /
`ai_order` / `ai_confidence`, removes the tag links it added, and deletes only the
folders and tags it created that are still empty/unused.

`200 { result: { bookmarks, tagLinks, tagsDeleted, foldersDeleted, undoneAt } }`.
Errors: `401`, `404`, **`409`** (still running, already undone, nothing to undo),
`500`.

### `POST /api/ai/brief`

`briefRequestSchema`:

```ts
{
  folderId?: string | null;
  bookmarkIds?: string[];
  save?: boolean;        // default false
  title?: string;        // used when save = true
}
```

A `refine` requires `folderId` **or** a non-empty `bookmarkIds`, else `422`.

Two modes:

| `save` | Behaviour | Response |
| --- | --- | --- |
| `false` (default) | `streamBrief()` → `streamText({ instructions: BRIEF_INSTRUCTIONS, … })` | **`text/plain` stream** via `result.toTextStreamResponse()` |
| `true` | `renderBriefMarkdown()` → `saveBrief()` | `201 { brief: Brief }` |

The stream is consumed by `streamText()` in
`src/components/lib/client-api.ts` via `response.body.getReader()`.

Errors: `401`, `402`, `403` (AI turned off), `404` (no owned source / empty
selection), `422`, `502`.

---

## 10. Briefs

### `GET /api/briefs`
`{ briefs: Brief[] }`, newest first, capped at 50. Full `content_md` is
included so the panel can render a saved brief without another request.

### `POST /api/briefs`

`saveBriefSchema`:

```ts
{
  title: string;                 // 1..120
  contentMd: string;             // 1..200k
  folderId?: string | null;
  bookmarkCount?: number;        // default 0
}
```

Response `201`: `{ brief: Brief }`.

Side effects: `saveBrief()` generates the id, attempts to upload
`doc-exports/{userId}/{briefId}.md` (service role; failures are swallowed), then
inserts the row with `storage_path` set only if the upload worked. The Markdown is
always stored inline in `content_md`, so a storage failure never loses a brief.

Errors: `401`, `403`, `422`, `500`.

### `DELETE /api/briefs/:id`
`{ ok: true }`. Removes the `doc-exports` object when `storage_path` is set
(best-effort), then the row. `404` if not owned.

---

## 11. Stripe

Full flow and state machine: [billing.md](./billing.md).

### `POST /api/stripe/checkout`

Request: `{}` (what the billing view sends; the body is not read).

Response: `{ url: string }`.

Side effects: reuses `profiles.stripe_customer_id`, or creates a customer
(`email`, `metadata.userId`) and persists the id **before** creating the session.
That write uses the **service-role** client because the `profiles` billing guard
blocks user-scoped writes to billing columns. The session is
`mode: "subscription"` with `client_reference_id: user.id`,
`subscription_data.metadata.userId`, `allow_promotion_codes: true`, and
`success_url`/`cancel_url` of `/billing?success=1` / `/billing?canceled=1`.

Errors: `401`, `403`, `422` (account has no email), `500` (customer id could not
be stored), `502` (Stripe error).

### `POST /api/stripe/portal`
Request: `{}`. Response: `{ url: string }`.
Errors: `401`, `403`, `409` when the user has no `stripe_customer_id` yet, `502`.

### `POST /api/stripe/webhook`

Not user-authenticated. `runtime = "nodejs"`, raw body via `await req.text()`,
`stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)`.

| Case | Response |
| --- | --- |
| Header missing | `400` |
| Signature invalid | `400` |
| Dedupe insert fails with `23505` | `200 { received: true, duplicate: true }` |
| Dedupe insert fails otherwise | `500` |
| Handled | `200 { received: true }` |
| Handler throws | `500` after deleting the `stripe_events` row, so Stripe retries |

Handled events: `checkout.session.completed`,
`customer.subscription.created`, `customer.subscription.updated`,
`customer.subscription.deleted`, `invoice.paid`,
`invoice.payment_failed`. Anything else is recorded in the ledger and answered
`200` without writes.

---

## 12. Calling the API from the client

Use `src/components/lib/client-api.ts`, never `fetch` directly:

```ts
const { bookmarks, total } = await apiFetch<{ bookmarks: BookmarkWithRelations[]; total: number }>(
  `/api/bookmarks?${params}`,
  { signal },
);
```

`apiFetch` adds `credentials: "same-origin"`, `cache: "no-store"`, JSON content
type when there is a body, and redirects to `/login` on `401`. `streamText()`
handles the brief stream. Errors arrive as `ApiError` with the server's message.

---

## Cross-references

- Why every route re-checks `getUser()` → [security.md](./security.md)
- Sync semantics behind `SyncResult` → [x-integration.md](./x-integration.md)
- AI result fields → [ai.md](./ai.md)
- Billing state machine → [billing.md](./billing.md)
- The generated columns `has_links`/`has_media` → [database.md](./database.md)
