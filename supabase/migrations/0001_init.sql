-- ============================================================================
-- MarkVault — initial schema
-- ============================================================================
-- Idempotent migration: every statement is safe to re-run.
--
-- Security model
-- --------------
--  * Every public table has RLS enabled.
--  * Row ownership is expressed as `(select auth.uid()) = user_id` with
--    `to authenticated`, which lets Postgres cache the auth.uid() call once per
--    statement instead of once per row.
--  * The token vault (`x_connection_secrets`) and `stripe_events` have RLS
--    enabled and NO policies at all: they are reachable only through the
--    service-role key from the server.
--  * `profiles` billing columns are write-protected by a trigger so a user
--    cannot self-upgrade to Pro by patching their own row.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Enums (as check constraints, to keep migrations additive and idempotent)
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- profiles
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               text not null,
  stripe_customer_id  text unique,
  subscription_status text not null default 'free'
                        check (subscription_status in ('free', 'active', 'past_due', 'canceled')),
  subscription_tier   text not null default 'free'
                        check (subscription_tier in ('free', 'pro')),
  current_period_end  timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.profiles is
  'One row per auth user. Billing columns are written only by the Stripe webhook.';

-- ----------------------------------------------------------------------------
-- stripe_events — webhook idempotency ledger
-- ----------------------------------------------------------------------------
create table if not exists public.stripe_events (
  event_id     text primary key,
  event_type   text not null,
  processed_at timestamptz not null default now()
);

comment on table public.stripe_events is
  'Primary key on the Stripe event id makes webhook handling idempotent.';

-- ----------------------------------------------------------------------------
-- x_connections — one row per connected X account
-- ----------------------------------------------------------------------------
create table if not exists public.x_connections (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  x_user_id     text not null,
  x_username    text not null,
  display_name  text,
  avatar_url    text,
  auth_mode     text not null default 'platform' check (auth_mode in ('platform', 'byo')),
  byo_client_id text,
  last_synced_at timestamptz,
  sync_cursor   text,
  sync_status   text not null default 'idle'
                  check (sync_status in ('idle', 'syncing', 'error')),
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, x_user_id)
);

comment on column public.x_connections.byo_client_id is
  'Non-secret half of a BYO X developer app; the secret lives in x_connection_secrets.';

-- ----------------------------------------------------------------------------
-- x_connection_secrets — AES-256-GCM vault (server-only)
-- ----------------------------------------------------------------------------
create table if not exists public.x_connection_secrets (
  connection_id           uuid primary key references public.x_connections(id) on delete cascade,
  encrypted_access_token  text not null,
  encrypted_refresh_token text not null,
  encrypted_byo_client_secret text,
  token_expires_at        timestamptz not null,
  updated_at              timestamptz not null default now()
);

comment on table public.x_connection_secrets is
  'Ciphertext only. No RLS policies exist, so no client role can read or write it.';

-- ----------------------------------------------------------------------------
-- folders
-- ----------------------------------------------------------------------------
create table if not exists public.folders (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  connection_id  uuid references public.x_connections(id) on delete cascade,
  parent_id      uuid references public.folders(id) on delete cascade,
  name           text not null check (length(trim(name)) between 1 and 80),
  slug           text not null,
  color          text not null default '#6366f1',
  icon           text not null default 'folder',
  ai_description text,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, slug)
);

comment on column public.folders.connection_id is
  'NULL = cross-account folder. Non-null = scoped to a single connected X account.';

-- ----------------------------------------------------------------------------
-- tags
-- ----------------------------------------------------------------------------
create table if not exists public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 40),
  slug       text not null,
  color      text not null default '#0ea5e9',
  created_at timestamptz not null default now(),
  unique (user_id, slug)
);

-- ----------------------------------------------------------------------------
-- bookmarks
-- ----------------------------------------------------------------------------
create table if not exists public.bookmarks (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  connection_id     uuid not null references public.x_connections(id) on delete cascade,
  x_tweet_id        text not null,
  author_handle     text not null,
  author_name       text,
  author_avatar     text,
  full_text         text not null default '',
  external_urls     jsonb not null default '[]'::jsonb,
  media_items       jsonb not null default '[]'::jsonb,
  tweet_created_at  timestamptz,
  bookmarked_order  bigint,
  folder_id         uuid references public.folders(id) on delete set null,
  eisenhower_quadrant text check (eisenhower_quadrant in ('do_now', 'schedule', 'delegate', 'archive')),
  ai_summary        text,
  ai_confidence     numeric(4, 3),
  is_read           boolean not null default false,
  is_archived       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  fts tsvector generated always as (
    to_tsvector(
      'english',
      coalesce(full_text, '') || ' ' || coalesce(author_handle, '') || ' ' || coalesce(ai_summary, '')
    )
  ) stored,
  unique (connection_id, x_tweet_id)
);

comment on column public.bookmarks.media_items is
  'Array of {url, previewUrl, type, storagePath, altText}: storagePath is the archived copy in bookmark-media.';

-- ----------------------------------------------------------------------------
-- bookmark_tags — M:N join
-- ----------------------------------------------------------------------------
create table if not exists public.bookmark_tags (
  bookmark_id uuid not null references public.bookmarks(id) on delete cascade,
  tag_id      uuid not null references public.tags(id) on delete cascade,
  primary key (bookmark_id, tag_id)
);

-- ----------------------------------------------------------------------------
-- briefs — AI-generated Markdown documents
-- ----------------------------------------------------------------------------
create table if not exists public.briefs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  title            text not null,
  content_md       text not null,
  folder_id        uuid references public.folders(id) on delete set null,
  bookmark_count   int not null default 0,
  storage_path     text,
  created_at       timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------------
create index if not exists bookmarks_fts_idx on public.bookmarks using gin (fts);
create index if not exists bookmarks_user_conn_created_idx
  on public.bookmarks (user_id, connection_id, created_at desc);
create index if not exists bookmarks_user_folder_idx on public.bookmarks (user_id, folder_id);
create index if not exists bookmarks_user_archived_idx on public.bookmarks (user_id, is_archived);
create index if not exists bookmarks_user_read_idx on public.bookmarks (user_id, is_read);
create index if not exists bookmarks_folder_idx on public.bookmarks (folder_id);
create index if not exists bookmarks_connection_idx on public.bookmarks (connection_id);
create index if not exists bookmark_tags_tag_idx on public.bookmark_tags (tag_id);
create index if not exists folders_user_idx on public.folders (user_id);
create index if not exists folders_parent_idx on public.folders (parent_id);
create index if not exists tags_user_idx on public.tags (user_id);
create index if not exists x_connections_user_idx on public.x_connections (user_id);
create index if not exists briefs_user_created_idx on public.briefs (user_id, created_at desc);
create index if not exists profiles_stripe_customer_idx on public.profiles (stripe_customer_id);

-- ----------------------------------------------------------------------------
-- updated_at maintenance
-- ----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'x_connections', 'folders', 'bookmarks']
  loop
    execute format('drop trigger if exists %I_touch on public.%I;', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I
         for each row execute function public.touch_updated_at();', t, t
    );
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- profiles: auto-create on signup + billing column guard
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Billing columns may only be changed by the service role (the Stripe webhook).
-- Without this, a user could PATCH their own profiles row and grant themselves Pro.
create or replace function public.protect_profile_billing()
returns trigger
language plpgsql
as $$
declare
  is_service boolean := coalesce(
    current_setting('request.jwt.claim.role', true),
    (current_setting('request.jwt.claims', true)::jsonb ->> 'role'),
    'authenticated'
  ) = 'service_role';
begin
  if not is_service then
    new.stripe_customer_id  := old.stripe_customer_id;
    new.subscription_status := old.subscription_status;
    new.subscription_tier   := old.subscription_tier;
    new.current_period_end  := old.current_period_end;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_billing on public.profiles;
create trigger profiles_protect_billing
  before update on public.profiles
  for each row execute function public.protect_profile_billing();

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.stripe_events        enable row level security;
alter table public.x_connections        enable row level security;
alter table public.x_connection_secrets enable row level security;
alter table public.folders              enable row level security;
alter table public.tags                 enable row level security;
alter table public.bookmarks            enable row level security;
alter table public.bookmark_tags        enable row level security;
alter table public.briefs               enable row level security;

-- profiles -------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- x_connections --------------------------------------------------------------
drop policy if exists "x_connections_select_own" on public.x_connections;
create policy "x_connections_select_own" on public.x_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "x_connections_insert_own" on public.x_connections;
create policy "x_connections_insert_own" on public.x_connections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "x_connections_update_own" on public.x_connections;
create policy "x_connections_update_own" on public.x_connections
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "x_connections_delete_own" on public.x_connections;
create policy "x_connections_delete_own" on public.x_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- x_connection_secrets: RLS on, deliberately ZERO policies.
-- Belt and braces: revoke table privileges from client roles entirely.
revoke all on public.x_connection_secrets from anon, authenticated;

-- stripe_events: RLS on, deliberately ZERO policies.
revoke all on public.stripe_events from anon, authenticated;

-- folders --------------------------------------------------------------------
drop policy if exists "folders_select_own" on public.folders;
create policy "folders_select_own" on public.folders
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "folders_insert_own" on public.folders;
create policy "folders_insert_own" on public.folders
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "folders_update_own" on public.folders;
create policy "folders_update_own" on public.folders
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "folders_delete_own" on public.folders;
create policy "folders_delete_own" on public.folders
  for delete to authenticated using ((select auth.uid()) = user_id);

-- tags -----------------------------------------------------------------------
drop policy if exists "tags_select_own" on public.tags;
create policy "tags_select_own" on public.tags
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "tags_insert_own" on public.tags;
create policy "tags_insert_own" on public.tags
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "tags_update_own" on public.tags;
create policy "tags_update_own" on public.tags
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "tags_delete_own" on public.tags;
create policy "tags_delete_own" on public.tags
  for delete to authenticated using ((select auth.uid()) = user_id);

-- bookmarks ------------------------------------------------------------------
drop policy if exists "bookmarks_select_own" on public.bookmarks;
create policy "bookmarks_select_own" on public.bookmarks
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "bookmarks_insert_own" on public.bookmarks;
create policy "bookmarks_insert_own" on public.bookmarks
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "bookmarks_update_own" on public.bookmarks;
create policy "bookmarks_update_own" on public.bookmarks
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "bookmarks_delete_own" on public.bookmarks;
create policy "bookmarks_delete_own" on public.bookmarks
  for delete to authenticated using ((select auth.uid()) = user_id);

-- bookmark_tags --------------------------------------------------------------
-- Ownership is derived from the parent bookmark, never from the client payload.
drop policy if exists "bookmark_tags_select_own" on public.bookmark_tags;
create policy "bookmark_tags_select_own" on public.bookmark_tags
  for select to authenticated
  using (exists (
    select 1 from public.bookmarks b
    where b.id = bookmark_tags.bookmark_id and b.user_id = (select auth.uid())
  ));

drop policy if exists "bookmark_tags_insert_own" on public.bookmark_tags;
create policy "bookmark_tags_insert_own" on public.bookmark_tags
  for insert to authenticated
  with check (exists (
    select 1 from public.bookmarks b
    where b.id = bookmark_tags.bookmark_id and b.user_id = (select auth.uid())
  ) and exists (
    select 1 from public.tags t
    where t.id = bookmark_tags.tag_id and t.user_id = (select auth.uid())
  ));

drop policy if exists "bookmark_tags_delete_own" on public.bookmark_tags;
create policy "bookmark_tags_delete_own" on public.bookmark_tags
  for delete to authenticated
  using (exists (
    select 1 from public.bookmarks b
    where b.id = bookmark_tags.bookmark_id and b.user_id = (select auth.uid())
  ));

-- briefs ---------------------------------------------------------------------
drop policy if exists "briefs_select_own" on public.briefs;
create policy "briefs_select_own" on public.briefs
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "briefs_insert_own" on public.briefs;
create policy "briefs_insert_own" on public.briefs
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "briefs_delete_own" on public.briefs;
create policy "briefs_delete_own" on public.briefs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- Storage
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('bookmark-media', 'bookmark-media', false, 10485760),
  ('doc-exports', 'doc-exports', false, 5242880)
on conflict (id) do nothing;

drop policy if exists "bookmark_media_select_own" on storage.objects;
create policy "bookmark_media_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bookmark-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "bookmark_media_insert_own" on storage.objects;
create policy "bookmark_media_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bookmark-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "bookmark_media_delete_own" on storage.objects;
create policy "bookmark_media_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bookmark-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "doc_exports_select_own" on storage.objects;
create policy "doc_exports_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'doc-exports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "doc_exports_insert_own" on storage.objects;
create policy "doc_exports_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'doc-exports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "doc_exports_delete_own" on storage.objects;
create policy "doc_exports_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'doc-exports'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
