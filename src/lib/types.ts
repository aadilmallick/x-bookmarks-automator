/**
 * Domain types shared by the database layer, route handlers, and the UI.
 *
 * These mirror the SQL schema in supabase/migrations/0001_init.sql. Keeping a
 * single source of truth avoids the `any` leakage that usually creeps into
 * Supabase clients.
 */

/** JSON value accepted by Postgres `jsonb` columns and Supabase clients. */
export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type SubscriptionStatus = "free" | "active" | "past_due" | "canceled";
export type SubscriptionTier = "free" | "pro";
export type AuthMode = "platform" | "byo";
export type SyncStatus = "idle" | "syncing" | "error";
export type EisenhowerQuadrant = "do_now" | "schedule" | "delegate" | "archive";

export interface Profile {
  id: string;
  email: string;
  stripe_customer_id: string | null;
  subscription_status: SubscriptionStatus;
  subscription_tier: SubscriptionTier;
  current_period_end: string | null;
  created_at: string;
  /** Master switch for chat, jobs and briefs. Missing means enabled. */
  ai_enabled?: boolean;
  /** Opt-in: auto-sort the Inbox after a sync inserts bookmarks. */
  auto_organize_after_sync?: boolean;
}

export interface XConnection {
  id: string;
  user_id: string;
  x_user_id: string;
  x_username: string;
  display_name: string | null;
  avatar_url: string | null;
  auth_mode: AuthMode;
  byo_client_id: string | null;
  last_synced_at: string | null;
  sync_cursor: string | null;
  sync_status: SyncStatus;
  last_error: string | null;
  created_at: string;
}

export interface Folder {
  id: string;
  user_id: string;
  connection_id: string | null;
  parent_id: string | null;
  name: string;
  slug: string;
  color: string;
  icon: string;
  ai_description: string | null;
  sort_order: number;
  created_at: string;
}

export interface Tag {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  color: string;
  created_at: string;
}

export interface MediaItem {
  /** Original URL at X / pbs.twimg.com. */
  url: string | null;
  previewUrl: string | null;
  type: "photo" | "video" | "animated_gif" | "unknown";
  mediaKey?: string;
  /** Path inside the private `bookmark-media` bucket, when archived. */
  storagePath?: string | null;
  altText?: string | null;
}

export interface ExternalUrl {
  url: string;
  displayUrl?: string;
  title?: string;
  host?: string;
}

export interface Bookmark {
  id: string;
  user_id: string;
  connection_id: string;
  x_tweet_id: string;
  author_handle: string;
  author_name: string | null;
  author_avatar: string | null;
  full_text: string;
  external_urls: ExternalUrl[];
  media_items: MediaItem[];
  tweet_created_at: string | null;
  bookmarked_order: number | null;
  folder_id: string | null;
  eisenhower_quadrant: EisenhowerQuadrant | null;
  ai_summary: string | null;
  ai_confidence: number | null;
  /** Curriculum rung written by AI auto-sort (0 starter … 3 advanced). */
  ai_level: number | null;
  /** Materialised curriculum sort key inside a folder. */
  ai_order: number | null;
  is_read: boolean;
  is_archived: boolean;
  created_at: string;
  /** Present when the API joins tags for display. */
  tags?: Tag[];
}

export interface Brief {
  id: string;
  user_id: string;
  title: string;
  content_md: string;
  folder_id: string | null;
  bookmark_count: number;
  storage_path: string | null;
  created_at: string;
}

/** A bookmark plus the joined bits the dashboard renders. */
export interface BookmarkWithRelations extends Bookmark {
  tags: Tag[];
  connection: Pick<XConnection, "id" | "x_username" | "avatar_url"> | null;
}

export const EISENHOWER_LABELS: Record<EisenhowerQuadrant, string> = {
  do_now: "Do now",
  schedule: "Schedule",
  delegate: "Delegate",
  archive: "Archive",
};
