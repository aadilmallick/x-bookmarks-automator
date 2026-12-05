import { getAuthContext } from "@/lib/auth";
import { jsonError } from "@/lib/api";
import { bookmarksToCsv, bookmarksToJson, bookmarksToObsidianMarkdown } from "@/lib/ai/brief";
import { uuidSchema } from "@/lib/validation";
import type { Bookmark, Folder } from "@/lib/types";

export const dynamic = "force-dynamic";

const FORMATS = ["md", "json", "csv"] as const;
type Format = (typeof FORMATS)[number];

const CONTENT_TYPE: Record<Format, string> = {
  md: "text/markdown; charset=utf-8",
  json: "application/json; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

/**
 * Export bookmarks in a portable format.
 *
 * The export is generated from the caller's RLS-scoped rows only; `ids` and
 * `folderId` narrow the set, they never widen it.
 */
export async function GET(request: Request) {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to export bookmarks.", 401);

  const url = new URL(request.url);
  const formatParam = (url.searchParams.get("format") ?? "md") as Format;
  if (!FORMATS.includes(formatParam)) return jsonError("Unsupported export format.", 422);

  const idsParam = url.searchParams.get("ids");
  const ids = idsParam ? idsParam.split(",").filter(Boolean) : [];
  for (const id of ids) {
    if (!uuidSchema.safeParse(id).success) return jsonError("Invalid bookmark id in export.", 422);
  }

  const folderId = url.searchParams.get("folderId");
  if (folderId && !uuidSchema.safeParse(folderId).success) {
    return jsonError("Invalid folder id in export.", 422);
  }

  let query = auth.supabase
    .from("bookmarks")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(2000);

  if (ids.length > 0) query = query.in("id", ids);
  if (folderId) query = query.eq("folder_id", folderId);

  const { data, error } = await query;
  if (error) return jsonError("Could not load bookmarks for export.", 500);

  const bookmarks = (data ?? []) as Bookmark[];

  if (bookmarks.length === 0) return jsonError("Nothing to export yet.", 404);

  const { data: folders } = await auth.supabase
    .from("folders")
    .select("id, name")
    .eq("user_id", auth.user.id);

  const body =
    formatParam === "json"
      ? bookmarksToJson(bookmarks)
      : formatParam === "csv"
        ? bookmarksToCsv(bookmarks)
        : bookmarksToObsidianMarkdown({
            bookmarks,
            folders: (folders ?? []) as Array<Pick<Folder, "id" | "name">>,
          });

  const stamp = new Date().toISOString().slice(0, 10);

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": CONTENT_TYPE[formatParam],
      "Content-Disposition": `attachment; filename="markvault-export-${stamp}.${formatParam}"`,
      "Cache-Control": "no-store",
    },
  });
}
