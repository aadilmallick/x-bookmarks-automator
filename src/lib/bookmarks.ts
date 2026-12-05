import type { Bookmark, BookmarkWithRelations, Tag, XConnection } from "@/lib/types";

/**
 * One canonical select string for bookmark reads.
 *
 * PostgREST embeds require the alias to match an FK. `bookmark_tags` is the
 * join table; `connection` is the FK to `x_connections`.
 */
export const BOOKMARK_SELECT =
  "*, bookmark_tags(tags(id,name,slug,color)), connection:x_connections(id,x_username,avatar_url)";

export interface RawBookmarkRow extends Partial<Bookmark> {
  id: string;
  bookmark_tags?: Array<{ tags: Tag | null }> | null;
  connection?: Pick<XConnection, "id" | "x_username" | "avatar_url"> | null;
}

/** Flatten the nested tag embeds into a plain `tags` array. */
export function mapBookmarkRow(row: RawBookmarkRow): BookmarkWithRelations {
  const { bookmark_tags, connection, ...rest } = row;
  return {
    ...(rest as unknown as BookmarkWithRelations),
    tags: (bookmark_tags ?? [])
      .map((link) => link.tags)
      .filter((tag): tag is Tag => tag !== null && tag !== undefined),
    connection: connection ?? null,
  };
}

export function mapBookmarkRows(rows: RawBookmarkRow[] | null | undefined): BookmarkWithRelations[] {
  return (rows ?? []).map(mapBookmarkRow);
}
