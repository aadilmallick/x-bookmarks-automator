-- Per-user rate limiting for the agent chat endpoint.
--
-- The chat route spends money on every turn (a tool-using turn can be several
-- model round trips), so it needs a limiter that survives a cold start and is
-- shared by every server instance. A table plus one atomic function is the
-- smallest thing that does that: counters live in Postgres, and the function
-- takes an advisory lock per user so two concurrent turns cannot both slip
-- under the limit.
--
-- Deliberately not RLS-readable: users have no business seeing or editing their
-- quota rows, and the route reaches it with the service role only.

create table if not exists public.ai_chat_usage (
  id         bigserial primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists ai_chat_usage_user_time_idx
  on public.ai_chat_usage (user_id, created_at desc);

alter table public.ai_chat_usage enable row level security;

-- No policies on purpose: only the service role (which bypasses RLS) and the
-- security-definer function below ever touch this table.

-- Consume one slot in the caller's window.
--
-- Returns whether the turn is allowed, how many slots are in use afterwards, the
-- configured limit, and how many seconds until the oldest slot ages out (0 when
-- the turn was allowed). Deleting aged-out rows on every call keeps the table
-- proportional to the number of active users, not to all history.
create or replace function public.consume_ai_chat_slot(
  p_user_id uuid,
  p_limit int,
  p_window_seconds int
)
returns table (allowed boolean, used int, limit_value int, retry_after_seconds int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used   int;
  v_oldest timestamptz;
  v_reset  timestamptz;
begin
  if p_limit is null or p_limit <= 0 then
    raise exception 'consume_ai_chat_slot: p_limit must be positive';
  end if;
  if p_window_seconds is null or p_window_seconds <= 0 then
    raise exception 'consume_ai_chat_slot: p_window_seconds must be positive';
  end if;

  -- Serialise concurrent turns for the same user.
  perform pg_advisory_xact_lock(hashtext('ai_chat_slot:' || p_user_id::text));

  delete from public.ai_chat_usage
   where user_id = p_user_id
     and created_at < now() - make_interval(secs => p_window_seconds);

  select count(*), min(created_at)
    into v_used, v_oldest
    from public.ai_chat_usage
   where user_id = p_user_id;

  if v_used >= p_limit then
    v_reset := v_oldest + make_interval(secs => p_window_seconds);
    return query
      select false,
             v_used,
             p_limit,
             greatest(1, ceil(extract(epoch from (v_reset - now()))))::int;
    return;
  end if;

  insert into public.ai_chat_usage (user_id) values (p_user_id);

  return query select true, v_used + 1, p_limit, 0;
end;
$$;

-- Only the server (service role) may consume slots; a signed-in user must not be
-- able to reset their own quota through PostgREST.
revoke all on function public.consume_ai_chat_slot(uuid, int, int) from public;
revoke all on function public.consume_ai_chat_slot(uuid, int, int) from anon;
revoke all on function public.consume_ai_chat_slot(uuid, int, int) from authenticated;
grant execute on function public.consume_ai_chat_slot(uuid, int, int) to service_role;
