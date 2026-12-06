# Database

Postgres (Supabase) is the system of record. Everything the UI shows comes from
these tables, and every table is protected by Row Level Security.

Source of truth:

- [`supabase/migrations/0001_init.sql`](../../supabase/migrations/0001_init.sql) — tables, triggers, indexes, RLS, storage buckets
- [`supabase/migrations/0002_bookmark_flags.sql`](../../supabase/migrations/0002_bookmark_flags.sql) — the generated `has_links` / `has_media` filter flags and their partial indexes

---

## 1. Entity map

```
auth.users (Supabase)
   │ 1
   ├──────────────► profiles             (billing state; auto-created by trigger)
   │ 1
   ├──────────────► x_connections        n  per user, unique (user_id, x_user_id)
   │                     │ 1
   │                     └────────────► x_connection_secrets   (1:1 vault, no policies)
   │ 1
   ├──────────────► folders              n  (parent_id → folders: nesting)
   │                     ▲
   │                     │ folder_id (on delete set null)
   ├──────────────► bookmarks ────┐       n  per connection, unique (connection_id, x_tweet_id)
   │                              │
   ├──────────────► tags ─────────┼──► bookmark_tags  (M:N, composite PK)
   │                              │
   ├──────────────► briefs ───────┘ folder_id (nullable)

stripe_events — standalone idempotency ledger, no FK to profiles.
```

`connection_id` appears on both `folders` and `bookmarks`:

- On **bookmarks** it is `not null` and cascades on delete, because a bookmark
  only exists relative to the X account it was read from.
- On **folders** it is `nullable`: `null` means a cross-account folder ("All
  accounts"), a value means the folder belongs to one account.

---

## 2. Tables

### `profiles`

| Column | Type | Intent |
| --- | --- | --- |
| `id` | `uuid` PK → `auth.users(id)` `on delete cascade` | Same id as the auth user; no separate lookup key. |
| `email` | `text not null` | Display and Stripe customer creation. |
| `stripe_customer_id` | `text unique` | Reused across checkout attempts so one user never gets two Stripe customers. |
| `subscription_status` | `text` check `free \| active \| past_due \| canceled` | Written **only** by the webhook. |
| `subscription_tier` | `text` check `free \| pro` | Derived from status; `pro` gates AI and media archival. |
| `current_period_end` | `timestamptz` | Shown on the billing page. |
| `ai_enabled` | `boolean not null default true` | Master switch for chat, jobs and briefs, enforced by every AI route and the chat tool. Owner-writable; not a billing column, so the trigger leaves it alone. |
| `auto_organize_after_sync` | `boolean not null default false` | Opt-in auto-sort of the Inbox after a sync inserts bookmarks. Spends credits without a click, hence the default. |
| `created_at`, `updated_at` | `timestamptz` | `updated_at` maintained by trigger. |

Created automatically by `handle_new_user()` (below), so no application code runs
on the signup path.

### `stripe_events`

| Column | Type | Intent |
| --- | --- | --- |
| `event_id` | `text` PK | Stripe's event id. A duplicate insert raises `23505`, which the webhook treats as "already processed, return 200". |
| `event_type` | `text not null` | Diagnostics: which events have been seen. |
| `processed_at` | `timestamptz default now()` | Retention/cleanup basis. |

This table is the entire idempotency mechanism. It has RLS enabled, zero
policies, and revoked grants for `anon`/`authenticated`.

### `x_connections`

| Column | Type | Intent |
| --- | --- | --- |
| `id` | `uuid` PK | Referenced by bookmarks, folders, and the vault. |
| `x_user_id` | `text not null` | Numeric X id as a string (X ids exceed 32-bit). Part of the identity key. |
| `x_username`, `display_name`, `avatar_url` | `text` | Rendered in the account switcher. |
| `auth_mode` | `text` check `platform \| byo` | Selects which OAuth client refreshes this connection. |
| `byo_client_id` | `text` | **Not** secret; the matching secret lives in the vault. |
| `sync_cursor` | `text` | `meta.next_token` of the last processed page. Resumed by incremental syncs. |
| `sync_status` | `text` check `idle \| syncing \| error` | Drives the sync button state. |
| `last_error` | `text` | Truncated to 500 chars by `sync.ts`; surfaced in the UI. |
| `unique (user_id, x_user_id)` | | Makes connect idempotent: re-authorizing the same account upserts. |

### `x_connection_secrets`

| Column | Type | Intent |
| --- | --- | --- |
| `connection_id` | `uuid` PK → `x_connections` `on delete cascade` | 1:1 with the connection. |
| `encrypted_access_token` | `text not null` | AES-256-GCM ciphertext (`v1.iv.tag.ct`). |
| `encrypted_refresh_token` | `text not null` | Rotated by X on every refresh; overwritten immediately. |
| `encrypted_byo_client_secret` | `text` | Only for `auth_mode = 'byo'`. |
| `token_expires_at` | `timestamptz not null` | Refresh decision uses a 2-minute safety margin. |

### `folders`

| Column | Type | Intent |
| --- | --- | --- |
| `parent_id` | `uuid` → `folders(id)` `on delete cascade` | Nested tree. Deleting a parent deletes its children. |
| `slug` | `text not null`, `unique (user_id, slug)` | Stable dedupe key for AI-created folders. |
| `ai_description` | `text` | Natural-language hint sent to the model so it can match existing folders before inventing new ones. |
| `color`, `icon` | `text` | Presentation only (`#6366f1`, `folder` defaults). |
| `name` | `text` check `length(trim(name)) between 1 and 80` | Bounded so UI truncation never has to guess. |

### `tags`

`unique (user_id, slug)` is what makes AI tagging idempotent: `upsert` with
`onConflict: "user_id,slug"` either creates the tag once or reuses it.

### `bookmarks`

| Column | Type | Intent |
| --- | --- | --- |
| `x_tweet_id` | `text not null` | Part of `unique (connection_id, x_tweet_id)` — the dedupe guarantee. |
| `full_text` | `text not null default ''` | Tweet text; may be empty for media-only posts. |
| `external_urls` | `jsonb default '[]'` | `[{url, displayUrl, title, host}]`, expanded from `entities.urls`. |
| `media_items` | `jsonb default '[]'` | `[{url, previewUrl, type, mediaKey, storagePath, altText}]`. `storagePath` is the archived copy. |
| `bookmarked_order` | `bigint` | Position in the sync run; useful for "newest first" within a page. |
| `eisenhower_quadrant` | `text` check `do_now \| schedule \| delegate \| archive` | Written by AI triage or manually. |
| `ai_summary` | `text` | One sentence; also part of the `fts` document. |
| `ai_confidence` | `numeric(4,3)` | Reserved for calibrated scoring; currently not populated. |
| `is_read`, `is_archived` | `boolean` | Smart-view filters. |
| `has_links` | `boolean` generated always … stored | `jsonb_array_length(external_urls) > 0`. Exists so the Saved-links view is a plain `eq` filter instead of an unexpressible `jsonb_array_length(...)` predicate through PostgREST. |
| `has_media` | `boolean` generated always … stored | `jsonb_array_length(media_items) > 0`. Same rationale; available for a "has media" filter. |
| `fts` | `tsvector` generated always … stored | See below. |

The generated column:

```sql
fts tsvector generated always as (
  to_tsvector('english',
    coalesce(full_text, '') || ' ' ||
    coalesce(author_handle, '') || ' ' ||
    coalesce(ai_summary, ''))
) stored
```

`to_tsvector(regconfig, text)` with an explicit config is immutable, which is what
makes a generated column legal. Because it is *stored*, updating a bookmark's
`ai_summary` rewrites its `fts` value automatically — no trigger, no backfill.

### `bookmark_tags`

Composite PK `(bookmark_id, tag_id)`. No surrogate id: the pair *is* the row.
`bookmark_tags_tag_idx` exists for the reverse direction ("all bookmarks with
this tag"), which the tag filter needs.

### `briefs`

Saved AI-generated Markdown. `content_md` is the document; `storage_path` records
the optional `doc-exports` copy; `bookmark_count` is a display statistic frozen at
generation time.

---

## 3. Index rationale

| Index | Query it serves |
| --- | --- |
| `bookmarks_fts_idx` (GIN on `fts`) | `WHERE fts @@ websearch_to_tsquery('english', $q)`. GIN is the required index type for `tsvector`. |
| `bookmarks_user_conn_created_idx` `(user_id, connection_id, created_at desc)` | The default dashboard list, per account, newest first. Leading `user_id` keeps it usable for "all accounts" too; the sort direction matches the query so no sort node is needed. |
| `bookmarks_user_folder_idx` `(user_id, folder_id)` | Folder view. |
| `bookmarks_user_archived_idx`, `bookmarks_user_read_idx` | Smart-view counts and filters. |
| `bookmarks_folder_idx`, `bookmarks_connection_idx` | FK maintenance and cascade checks; Postgres does not index FKs automatically. |
| `bookmarks_user_links_idx`, `bookmarks_user_media_idx` | **Partial** indexes (`where has_links` / `where has_media`). The Saved-links view filters `is_archived = false and has_links = true`, so the partial index is smaller than a full one and matches the predicate directly. |
| `bookmark_tags_tag_idx` | "Bookmarks tagged X". |
| `folders_user_idx`, `folders_parent_idx` | Tree render; cascade on parent delete. |
| `tags_user_idx` | Tag list. |
| `x_connections_user_idx` | Account switcher. |
| `briefs_user_created_idx` | Saved-briefs list. |
| `profiles_stripe_customer_idx` | Webhook lookups by `stripe_customer_id` (the unique constraint already indexes it; this is explicit and harmless). |

Every RLS-filtered column (`user_id` on each table) is the leading column of at
least one index, which is what keeps policy predicates from becoming sequential
scans.

---

## 4. Triggers and functions

| Object | Type | Purpose |
| --- | --- | --- |
| `handle_new_user()` | `security definer` function | Inserts the `profiles` row on `auth.users` insert, `on conflict do nothing`. `set search_path = public` prevents search-path hijacking of a definer function. |
| `on_auth_user_created` | trigger on `auth.users` after insert | Calls the above. |
| `touch_updated_at()` | function | Sets `new.updated_at = now()`. |
| `{table}_touch` | triggers on `profiles`, `x_connections`, `folders`, `bookmarks` | Calls `touch_updated_at`. Created in a `do $$ … foreach` loop so the migration stays short. |
| `protect_profile_billing()` | function + `profiles_protect_billing` trigger | Forces the five billing columns back to `OLD` values unless the request role is `service_role`. |

### The billing guard, in detail

```sql
is_service := coalesce(
  current_setting('request.jwt.claim.role', true),
  (current_setting('request.jwt.claims', true)::jsonb ->> 'role'),
  'authenticated'
) = 'service_role';
```

A `BEFORE UPDATE` trigger cannot be bypassed by the client, and RLS cannot express
"this user may update the row but not these columns". This trigger is the only
mechanism that stops a user from `PATCH`ing their own `profiles` row to
`subscription_tier = 'pro'`. If the settings are missing entirely (a migration or
`psql` session), it defaults to `authenticated`, i.e. **deny** — fail closed.

---

## 5. RLS matrix

Ownership predicate everywhere: `(select auth.uid()) = user_id`, wrapped in
`select` so Postgres evaluates `auth.uid()` once per statement instead of once per
row. All policies are `to authenticated`; `anon` gets nothing.

| Table | SELECT | INSERT | UPDATE | DELETE | Notes |
| --- | --- | --- | --- | --- | --- |
| `profiles` | own | — (trigger) | own | — | Billing columns frozen by trigger. |
| `x_connections` | own | own | own | own | Deleting cascades bookmarks, folders, vault row. |
| `x_connection_secrets` | **nobody** | **nobody** | **nobody** | **nobody** | RLS on, zero policies, `revoke all` from `anon, authenticated`. |
| `folders` | own | own | own | own | |
| `tags` | own | own | own | own | |
| `bookmarks` | own | own | own | own | |
| `bookmark_tags` | parent bookmark is yours | bookmark **and** tag are yours | — | parent bookmark is yours | Ownership derived from the row it links, never from the payload. |
| `briefs` | own | own | — | own | Briefs are immutable once written. |
| `stripe_events` | **nobody** | **nobody** | **nobody** | **nobody** | Ledger only the webhook touches. |

`bookmark_tags` is the subtle one. Its `insert` policy requires two `exists`
subqueries, which is what prevents a user from linking their own bookmark to
*someone else's* tag id (or vice versa) to leak taxonomy across tenants.

---

## 6. Storage

Two private buckets, created by the migration:

| Bucket | Public | Size limit | Contents |
| --- | --- | --- | --- |
| `bookmark-media` | no | 10 MB | Archived tweet images / video thumbnails |
| `doc-exports` | no | 5 MB | Saved brief `.md` files |

### Path convention

```
{userId}/{tweetId}/{mediaKey}.{ext}
```

Written by `archiveMediaItems()` in `src/lib/media.ts`; the extension comes from
the response `Content-Type` with a URL fallback (`jpg|png|webp|gif`). Every
storage policy slices `(storage.foldername(name))[1]` and compares it to
`auth.uid()::text`, so the first path segment *is* the authorization boundary. A
path that does not start with the caller's user id is rejected by RLS, not by
application code.

Reading is via short-lived signed URLs (`signedMediaUrl()`, 10-minute default)
because the buckets are private. `deleteTweetMedia()` lists the tweet prefix and
removes every object under it.

---

## 7. Migration workflow

Both migrations are **idempotent**: `create table if not exists`,
`add column if not exists`, `drop policy if exists` before each `create policy`,
`create or replace function`, `create index if not exists`, and
`on conflict do nothing` for bucket seeds. Re-running them is safe.

### Applying to the linked project

```bash
# .env holds SUPABASE_DATABASE_PASSWORD
source scripts/source-env.sh .env
supabase db push --password "$SUPABASE_DATABASE_PASSWORD" --include-all
```

`--include-all` is what allows the first migration to run on a project whose
migration history is empty.

### Adding a new migration

1. Create `supabase/migrations/000N_<slug>.sql` (0001 and 0002 are applied). Never edit an applied migration.
2. Prefer additive DDL. `add column if not exists`, `create index concurrently`
   where the table is large, `drop policy if exists` before replacing one.
3. Any new table needs, in the same file: `enable row level security`, at least
   one policy per operation the app performs, and an index on the RLS predicate
   column.
4. Any new table that only the server touches should get RLS on, **no** policies,
   and `revoke all … from anon, authenticated` — the `x_connection_secrets`
   pattern.
5. Update [security.md](./security.md) and [architecture.md](./architecture.md)
   if the trust boundary moved.
6. Apply to the dev project, then run the Supabase security advisors and confirm
   zero "RLS disabled" findings.

### Verifying RLS by hand

```sql
-- as the authenticated role, with a real user JWT
set local role authenticated;
set local request.jwt.claims = '{"sub":"<user-uuid>","role":"authenticated"}';

select count(*) from public.x_connection_secrets;  -- expect: permission denied
select count(*) from public.bookmarks where user_id <> '<user-uuid>'; -- expect: 0
```

---

## 8. Query patterns the code relies on

| Operation | Predicate | Index used |
| --- | --- | --- |
| Dashboard list | `user_id = $1 [and connection_id = $2] order by created_at desc` | `bookmarks_user_conn_created_idx` |
| Full-text search | `fts @@ websearch_to_tsquery('english', $q)` | `bookmarks_fts_idx` |
| Incremental sync dedupe | `connection_id = $1 and x_tweet_id = any($2)` | `unique (connection_id, x_tweet_id)` |
| Tag filter | join `bookmark_tags` on `tag_id` | `bookmark_tags_tag_idx` |
| Saved-links view | `user_id = $1 and is_archived = false and has_links` | `bookmarks_user_links_idx` |
| Quota count | `count(*) where connection_id = $1` | `bookmarks_connection_idx` |
| Webhook identity | `stripe_customer_id = $1` | `profiles_stripe_customer_idx` |

---

## Cross-references

- Why these policies exist (threat model) → [security.md](./security.md)
- How the vault is written → [x-integration.md](./x-integration.md)
- Webhook writes to `profiles` → [billing.md](./billing.md)
