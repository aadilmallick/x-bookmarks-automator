-- ============================================================================
-- MarkVault — durable AI jobs
-- ============================================================================
-- Long AI operations (auto-sort, auto-tag) run as Vercel Workflow runs, not as
-- a request the browser keeps open. Their state therefore has to live in
-- Postgres so that:
--
--   * a reload, a second tab, or a new device can reattach to a running job;
--   * the UI can long-poll that one row (status, counts and its `log` column)
--     for near-realtime "which step is it on" visibility;
--   * a canceled or crashed run leaves an auditable trace.
--
-- Security model (same as x_connection_secrets): RLS is enabled and the ONLY
-- policy is `select` for the owning user. Inserts and updates are performed by
-- the service-role client inside the workflow steps, never by the browser.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- bookmarks — curriculum ordering written by auto-sort
-- ----------------------------------------------------------------------------
-- `ai_level` is the curriculum rung (0 = start here … 3 = advanced).
-- `ai_order` is the materialised sort key inside a folder, so a plain
-- `order by ai_order` reproduces the AI's curriculum without extra joins.
alter table public.bookmarks
  add column if not exists ai_level smallint
    check (ai_level is null or ai_level between 0 and 3);

alter table public.bookmarks
  add column if not exists ai_order integer;

comment on column public.bookmarks.ai_level is
  'Curriculum rung assigned by AI auto-sort: 0 starter, 1 foundations, 2 practice, 3 advanced.';
comment on column public.bookmarks.ai_order is
  'Materialised curriculum sort key within a folder (level * 1000 + arrival rank).';

create index if not exists bookmarks_curriculum_idx
  on public.bookmarks (user_id, folder_id, ai_order)
  where ai_order is not null;

-- ----------------------------------------------------------------------------
-- ai_jobs — one row per background AI run
-- ----------------------------------------------------------------------------
create table if not exists public.ai_jobs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('auto-sort', 'auto-tag')),
  status      text not null default 'queued'
                check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  step        text,
  step_label  text,
  step_index  int not null default 0,
  total_steps int not null default 0,
  progress    int not null default 0 check (progress between 0 and 100),
  processed   int not null default 0,
  total_items int not null default 0,
  message     text,
  result      jsonb,
  error       text,
  log         jsonb not null default '[]'::jsonb,
  run_id      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  started_at  timestamptz,
  finished_at timestamptz
);

comment on table public.ai_jobs is
  'Durable background AI runs. Written only by workflow steps via the service role.';

-- The activity log lives on the row it describes: the card renders six lines, so
-- an array needs no cursor, no second policy and no second query per poll. The
-- worker keeps it to the newest 40 entries.
comment on column public.ai_jobs.log is
  'Append-only activity log, newest last, capped at 40 entries by the worker.';

create index if not exists ai_jobs_user_created_idx
  on public.ai_jobs (user_id, created_at desc);

-- Partial index for "reattach to whatever is running for this user".
create index if not exists ai_jobs_active_idx
  on public.ai_jobs (user_id, status)
  where status in ('queued', 'running');

-- ----------------------------------------------------------------------------
-- Row level security
-- ----------------------------------------------------------------------------
alter table public.ai_jobs enable row level security;

drop policy if exists "ai_jobs_select_own" on public.ai_jobs;
create policy "ai_jobs_select_own" on public.ai_jobs
  for select to authenticated
  using ((select auth.uid()) = user_id);
