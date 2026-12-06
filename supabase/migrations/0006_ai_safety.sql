-- ============================================================================
-- MarkVault — AI safety rails: one job at a time, preview/undo, opt-out
-- ============================================================================
-- Three gaps closed here, all server-side so no client can route around them:
--
--   1. A single active job per user. The API checked nothing before, so two
--      tabs (or the chat tool plus a button) could run two workflows over the
--      same bookmarks at once and double-charge the model. A partial unique
--      index makes the invariant hold in Postgres, not in a race-prone read.
--
--   2. Dry runs and undo. A run records what it would change before changing
--      anything, and records the previous state of every row it touched, so a
--      bad plan can be reviewed first and reverted after.
--
--   3. Per-user AI opt-out, and auto-organize after a sync (a preference, not
--      a default: it spends credits without a click).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. One queued/running job per user
-- ----------------------------------------------------------------------------
-- Pre-existing duplicates would make the index creation fail. Only the newest
-- active run survives; anything older is marked canceled so the UI and the
-- worker agree that it is over.
update public.ai_jobs as older
   set status = 'canceled',
       message = 'Superseded by a newer run',
       finished_at = coalesce(older.finished_at, now()),
       updated_at = now()
 where older.status in ('queued', 'running')
   and exists (
     select 1
       from public.ai_jobs as newer
      where newer.user_id = older.user_id
        and newer.status in ('queued', 'running')
        and newer.created_at > older.created_at
   );

drop index if exists public.ai_jobs_one_active_per_user;
create unique index ai_jobs_one_active_per_user
  on public.ai_jobs (user_id)
  where status in ('queued', 'running');

comment on index public.ai_jobs_one_active_per_user is
  'At most one queued/running AI job per user. Backs the 409 from POST /api/ai/jobs.';

-- ----------------------------------------------------------------------------
-- 2. Preview + undo
-- ----------------------------------------------------------------------------
alter table public.ai_jobs
  add column if not exists dry_run boolean not null default false;

alter table public.ai_jobs
  add column if not exists undo jsonb;

comment on column public.ai_jobs.dry_run is
  'True when the run only computed what it would change and wrote nothing.';
comment on column public.ai_jobs.undo is
  'Previous state of every row a real run touched, for POST /api/ai/jobs/:id/undo.';

-- ----------------------------------------------------------------------------
-- 3. AI preferences
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists ai_enabled boolean not null default true;

alter table public.profiles
  add column if not exists auto_organize_after_sync boolean not null default false;

comment on column public.profiles.ai_enabled is
  'Master switch for every AI surface: chat, jobs and briefs. Enforced server-side.';
comment on column public.profiles.auto_organize_after_sync is
  'Start an auto-sort of the Inbox after a sync inserts bookmarks. Off by default.';

-- The billing guard trigger only rewrites billing columns, so these two stay
-- editable by their owner through the existing profiles_update_own policy.
