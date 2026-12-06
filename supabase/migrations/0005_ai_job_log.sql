-- ============================================================================
-- MarkVault — the job activity log moves onto the job row
-- ============================================================================
-- `ai_job_events` bought nothing the job row could not hold: it needed its own
-- RLS policy, an identity cursor for long polling, a dedupe read before every
-- append, and a second query on every poll tick. The card renders at most six
-- lines, so an append-only `jsonb` array on `ai_jobs` (newest last, capped at 40
-- entries by the worker) is the whole feature with one table instead of two.
--
-- `updated_at` already changes on every worker write, which is what the long
-- poll watches, so dropping the cursor loses nothing.
-- ============================================================================

alter table public.ai_jobs
  add column if not exists log jsonb not null default '[]'::jsonb;

comment on column public.ai_jobs.log is
  'Append-only activity log, newest last, capped at 40 entries by the worker.';

-- Per-run history of past jobs is intentionally not migrated: the card only
-- ever shows a running or just-finished run, and each run's own history has
-- already served its purpose.
drop table if exists public.ai_job_events;
