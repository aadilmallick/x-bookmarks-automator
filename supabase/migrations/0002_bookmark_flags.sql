-- ============================================================================
-- MarkVault — bookmark filter flags
-- ============================================================================
-- The "Saved links" and "Has media" views need server-side predicates, and
-- filtering on `jsonb_array_length(external_urls) > 0` through PostgREST is not
-- expressible without an RPC. Two generated columns (stored, immutable
-- expressions) keep filtering indexable and the query simple.
-- ============================================================================

alter table public.bookmarks
  add column if not exists has_links boolean
    generated always as (jsonb_array_length(external_urls) > 0) stored;

alter table public.bookmarks
  add column if not exists has_media boolean
    generated always as (jsonb_array_length(media_items) > 0) stored;

create index if not exists bookmarks_user_links_idx
  on public.bookmarks (user_id, has_links) where has_links;

create index if not exists bookmarks_user_media_idx
  on public.bookmarks (user_id, has_media) where has_media;

comment on column public.bookmarks.has_links is
  'Generated: true when external_urls contains at least one link.';
comment on column public.bookmarks.has_media is
  'Generated: true when media_items contains at least one attachment.';
