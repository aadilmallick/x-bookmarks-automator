import { describe, expect, it, vi } from "vitest";
import { archiveMediaItems, MEDIA_BUCKET, signedMediaUrl } from "@/lib/media";
import type { MediaItem } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

function adminWith(upload: ReturnType<typeof vi.fn> = vi.fn(async () => ({ error: null }))) {
  const bucket = { upload, createSignedUrl: vi.fn(async () => ({ data: { signedUrl: "https://signed" }, error: null })) };
  return {
    client: { storage: { from: vi.fn(() => bucket) } } as unknown as SupabaseClient,
    upload,
  };
}

function imageFetch(bytes = 128, contentType = "image/jpeg") {
  return vi.fn(async () => new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "content-type": contentType },
  }));
}

const photo: MediaItem = {
  mediaKey: "3_1",
  type: "photo",
  url: "https://pbs.twimg.com/media/abc.jpg",
  previewUrl: null,
  storagePath: null,
};

describe("archiveMediaItems", () => {
  it("uploads a photo into the user-scoped path", async () => {
    const { client, upload } = adminWith();
    const result = await archiveMediaItems({
      admin: client,
      userId: "user-1",
      tweetId: "999",
      items: [photo],
      fetchImpl: imageFetch() as unknown as typeof fetch,
    });

    expect(result[0]?.storagePath).toBe("user-1/999/3_1.jpg");
    expect(upload).toHaveBeenCalledWith(
      "user-1/999/3_1.jpg",
      expect.any(Uint8Array),
      expect.objectContaining({ contentType: "image/jpeg", upsert: true }),
    );
  });

  it("derives the extension from the content type", async () => {
    const { client, upload } = adminWith();
    await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [photo],
      fetchImpl: imageFetch(64, "image/webp") as unknown as typeof fetch,
    });
    expect(upload).toHaveBeenCalledWith("u/1/3_1.webp", expect.anything(), expect.anything());
  });

  it("uses the preview image for video attachments", async () => {
    const { client, upload } = adminWith();
    await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [{ ...photo, type: "video", url: "https://video", previewUrl: "https://preview.mp4.jpg" }],
      fetchImpl: imageFetch() as unknown as typeof fetch,
    });
    expect(upload).toHaveBeenCalledWith("u/1/3_1.jpg", expect.anything(), expect.anything());
  });

  it("keeps the bookmark when the download fails", async () => {
    const { client, upload } = adminWith();
    const failing = vi.fn(async () => new Response("", { status: 404 }));

    const result = await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [photo],
      fetchImpl: failing as unknown as typeof fetch,
    });

    expect(result[0]?.storagePath).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it("skips oversized assets", async () => {
    const { client, upload } = adminWith();
    const result = await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [photo],
      fetchImpl: imageFetch(9 * 1024 * 1024) as unknown as typeof fetch,
    });

    expect(result[0]?.storagePath).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it("records a null path when storage rejects the upload", async () => {
    const failingUpload = vi.fn(async () => ({ error: { message: "bucket full" } }));
    const { client } = adminWith(failingUpload);

    const result = await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [photo],
      fetchImpl: imageFetch() as unknown as typeof fetch,
    });

    expect(result[0]?.storagePath).toBeNull();
  });

  it("handles items with no usable URL", async () => {
    const { client, upload } = adminWith();
    const result = await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: [{ ...photo, type: "unknown", url: null, previewUrl: null }],
    });

    expect(result[0]?.storagePath).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it("caps archival at four items per tweet", async () => {
    const { client } = adminWith();
    const many: MediaItem[] = Array.from({ length: 6 }, (_, index) => ({
      ...photo,
      mediaKey: `m${index}`,
    }));

    const result = await archiveMediaItems({
      admin: client,
      userId: "u",
      tweetId: "1",
      items: many,
      fetchImpl: imageFetch() as unknown as typeof fetch,
    });

    expect(result).toHaveLength(4);
  });
});

describe("signedMediaUrl", () => {
  it("returns a short-lived URL", async () => {
    const { client } = adminWith();
    await expect(signedMediaUrl(client, "u/1/3_1.jpg", 60)).resolves.toBe("https://signed");
  });

  it("uses the bookmark-media bucket", async () => {
    expect(MEDIA_BUCKET).toBe("bookmark-media");
  });
});
