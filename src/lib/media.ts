import type { MediaItem } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Media archival — the "saved from deletion" guarantee.
 *
 * When a tweet is deleted, its images disappear from pbs.twimg.com. Copying the
 * bytes into the private `bookmark-media` bucket at sync time means the save
 * survives the original post.
 */

export const MEDIA_BUCKET = "bookmark-media";
const MAX_BYTES = 8 * 1024 * 1024; // matches the bucket's 10 MB limit with headroom
const MAX_ITEMS_PER_TWEET = 4;

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function extensionFor(contentType: string | null, url: string): string {
  const mime = contentType?.split(";")[0]?.trim().toLowerCase();
  if (mime && EXTENSION_BY_MIME[mime]) return EXTENSION_BY_MIME[mime];
  const match = /\.(jpe?g|png|webp|gif)(?:\?|$)/i.exec(url);
  return match?.[1]?.toLowerCase().replace("jpeg", "jpg") ?? "jpg";
}

export interface ArchiveArgs {
  admin: SupabaseClient;
  userId: string;
  tweetId: string;
  items: MediaItem[];
  fetchImpl?: typeof fetch;
}

/**
 * Download and store each image/video thumbnail.
 * Failures are non-fatal: the bookmark is still saved with its original URL.
 */
export async function archiveMediaItems({
  admin,
  userId,
  tweetId,
  items,
  fetchImpl = fetch,
}: ArchiveArgs): Promise<MediaItem[]> {
  const results: MediaItem[] = [];

  for (const [index, item] of items.slice(0, MAX_ITEMS_PER_TWEET).entries()) {
    const sourceUrl = item.type === "photo" ? (item.url ?? item.previewUrl) : item.previewUrl;
    if (!sourceUrl) {
      results.push({ ...item, storagePath: null });
      continue;
    }

    try {
      const response = await fetchImpl(sourceUrl, {
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (!response.ok) {
        results.push({ ...item, storagePath: null });
        continue;
      }

      const contentType = response.headers.get("content-type");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
        results.push({ ...item, storagePath: null });
        continue;
      }

      const ext = extensionFor(contentType, sourceUrl);
      const storagePath = `${userId}/${tweetId}/${item.mediaKey ?? `media-${index}`}.${ext}`;

      const { error } = await admin.storage
        .from(MEDIA_BUCKET)
        .upload(storagePath, bytes, {
          contentType: contentType ?? `image/${ext}`,
          upsert: true,
          cacheControl: "31536000",
        });

      results.push({ ...item, storagePath: error ? null : storagePath });
    } catch {
      results.push({ ...item, storagePath: null });
    }
  }

  return results;
}

/** Create a short-lived signed URL for a private archived asset. */
export async function signedMediaUrl(
  admin: SupabaseClient,
  storagePath: string,
  expiresInSeconds = 60 * 10,
): Promise<string | null> {
  const { data, error } = await admin.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error || !data) return null;
  return data.signedUrl;
}

/** Remove every archived asset for a tweet (used when deleting a bookmark). */
export async function deleteTweetMedia(
  admin: SupabaseClient,
  userId: string,
  tweetId: string,
): Promise<void> {
  const prefix = `${userId}/${tweetId}`;
  const { data } = await admin.storage.from(MEDIA_BUCKET).list(prefix);
  if (!data || data.length === 0) return;
  await admin.storage.from(MEDIA_BUCKET).remove(data.map((file) => `${prefix}/${file.name}`));
}
