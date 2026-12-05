import type { ExternalUrl, MediaItem } from "@/lib/types";

/**
 * Minimal typed client for the X API v2 endpoints MarkVault needs.
 *
 * Only two reads exist: `/2/users/me` (identity) and
 * `/2/users/{id}/bookmarks` (the vault source). Keeping the surface tiny means
 * fewer surprises when X changes response shapes.
 */

export const BOOKMARK_TWEET_FIELDS = ["created_at", "entities", "public_metrics"] as const;
export const BOOKMARK_USER_FIELDS = ["name", "username", "profile_image_url"] as const;
export const BOOKMARK_MEDIA_FIELDS = ["url", "preview_image_url", "type", "alt_text"] as const;
export const BOOKMARK_EXPANSIONS = ["author_id", "attachments.media_keys"] as const;
/** X caps this endpoint at 100 per page. */
export const MAX_BOOKMARKS_PER_PAGE = 100;

export interface XUser {
  id: string;
  name: string;
  username: string;
  profile_image_url?: string;
}

export interface XMediaObject {
  media_key: string;
  type: string;
  url?: string;
  preview_image_url?: string;
  alt_text?: string;
}

export interface XTweet {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  entities?: {
    urls?: Array<{ expanded_url?: string; display_url?: string; url?: string; title?: string }>;
  };
  attachments?: { media_keys?: string[] };
}

export interface XBookmarksPage {
  data?: XTweet[];
  includes?: { users?: XUser[]; media?: XMediaObject[] };
  meta?: { result_count?: number; next_token?: string };
}

export type XApiErrorCode = "unauthorized" | "rate_limited" | "forbidden" | "not_found" | "server" | "unknown";

export class XApiError extends Error {
  constructor(
    message: string,
    readonly code: XApiErrorCode,
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "XApiError";
  }
}

function classify(status: number): XApiErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server";
  return "unknown";
}

async function xGet<T>(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<T> {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const retryAfter = Number(response.headers.get("x-rate-limit-reset") ?? "") || undefined;
    throw new XApiError(
      `X API request failed with ${response.status}`,
      classify(response.status),
      response.status,
      retryAfter,
    );
  }

  return (await response.json()) as T;
}

/** Resolve the numeric X user id and public profile for a fresh token. */
export async function fetchXMe(
  args: { accessToken: string; fetchImpl?: typeof fetch },
): Promise<XUser> {
  const url = new URL("https://api.x.com/2/users/me");
  url.searchParams.set("user.fields", "id,name,username,profile_image_url");

  const body = await xGet<{ data?: XUser }>(url.toString(), args.accessToken, args.fetchImpl ?? fetch);
  if (!body.data?.id) {
    throw new XApiError("X did not return a user for this token", "unknown", 200);
  }
  return body.data;
}

export interface FetchBookmarksArgs {
  accessToken: string;
  xUserId: string;
  paginationToken?: string;
  maxResults?: number;
  fetchImpl?: typeof fetch;
}

/** One page of the authenticated user's bookmarks. */
export async function fetchBookmarksPage({
  accessToken,
  xUserId,
  paginationToken,
  maxResults = MAX_BOOKMARKS_PER_PAGE,
  fetchImpl = fetch,
}: FetchBookmarksArgs): Promise<XBookmarksPage> {
  const url = new URL(`https://api.x.com/2/users/${encodeURIComponent(xUserId)}/bookmarks`);
  url.searchParams.set("max_results", String(Math.min(Math.max(maxResults, 1), MAX_BOOKMARKS_PER_PAGE)));
  url.searchParams.set("expansions", BOOKMARK_EXPANSIONS.join(","));
  url.searchParams.set("tweet.fields", BOOKMARK_TWEET_FIELDS.join(","));
  url.searchParams.set("user.fields", BOOKMARK_USER_FIELDS.join(","));
  url.searchParams.set("media.fields", BOOKMARK_MEDIA_FIELDS.join(","));
  if (paginationToken) url.searchParams.set("pagination_token", paginationToken);

  return xGet<XBookmarksPage>(url.toString(), accessToken, fetchImpl);
}

/** Strip the size suffix X appends so we can request a larger variant. */
function upgradeAvatar(url: string | undefined): string | null {
  if (!url) return null;
  return url.replace(/_(normal|bigger|mini)\.(jpg|png|webp|gif)$/i, "_400x400.$2");
}

function toMediaItems(tweet: XTweet, mediaByKey: Map<string, XMediaObject>): MediaItem[] {
  const keys = tweet.attachments?.media_keys ?? [];
  const items: MediaItem[] = [];
  for (const key of keys.slice(0, 4)) {
    const media = mediaByKey.get(key);
    if (!media) continue;
    const type =
      media.type === "photo" || media.type === "video" || media.type === "animated_gif"
        ? media.type
        : "unknown";
    items.push({
      mediaKey: media.media_key,
      type,
      url: media.url ?? null,
      previewUrl: media.preview_image_url ?? media.url ?? null,
      altText: media.alt_text ?? null,
      storagePath: null,
    });
  }
  return items;
}

/** t.co links are useless once archived; prefer the expanded target. */
function toExternalUrls(tweet: XTweet): ExternalUrl[] {
  const seen = new Set<string>();
  const urls: ExternalUrl[] = [];
  for (const entity of tweet.entities?.urls ?? []) {
    const expanded = entity.expanded_url;
    if (!expanded || seen.has(expanded)) continue;
    seen.add(expanded);
    let host: string | undefined;
    try {
      host = new URL(expanded).hostname.replace(/^www\./, "");
    } catch {
      host = undefined;
    }
    urls.push({
      url: expanded,
      displayUrl: entity.display_url,
      title: entity.title,
      host,
    });
    if (urls.length === 8) break;
  }
  return urls;
}

export interface BookmarkInsertRow {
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
}

/** Map an API tweet into a bookmarks insert row. */
export function mapTweetToRow(
  tweet: XTweet,
  page: XBookmarksPage,
  ctx: { userId: string; connectionId: string; order: number },
): BookmarkInsertRow {
  const users = new Map((page.includes?.users ?? []).map((u) => [u.id, u]));
  const media = new Map((page.includes?.media ?? []).map((m) => [m.media_key, m]));
  const author = tweet.author_id ? users.get(tweet.author_id) : undefined;

  return {
    user_id: ctx.userId,
    connection_id: ctx.connectionId,
    x_tweet_id: tweet.id,
    author_handle: author?.username ?? "unknown",
    author_name: author?.name ?? null,
    author_avatar: upgradeAvatar(author?.profile_image_url),
    full_text: tweet.text ?? "",
    external_urls: toExternalUrls(tweet),
    media_items: toMediaItems(tweet, media),
    tweet_created_at: tweet.created_at ? new Date(tweet.created_at).toISOString() : null,
    bookmarked_order: ctx.order,
  };
}
