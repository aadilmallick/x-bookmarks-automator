import { getAuthContext } from "@/lib/auth";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { slugToLabel, normalizeTag } from "@/lib/slug";
import { tagCreateSchema } from "@/lib/validation";
import type { Tag } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to view tags.", 401);

  const { data, error } = await auth.supabase
    .from("tags")
    .select("*")
    .eq("user_id", auth.user.id)
    .order("name", { ascending: true });

  if (error) return jsonError("Could not load tags.", 500);

  return jsonOk({ tags: (data ?? []) as Tag[] });
}

/** Create a tag. The slug is normalized so "AI Tools" and "ai-tools" collide. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to create tags.", 401);

  const parsed = await parseBody(request, tagCreateSchema);
  if (!parsed.ok) return parsed.response;

  const slug = normalizeTag(parsed.data.name);
  if (!slug) return jsonError("Tag names need at least one letter or number.", 422);

  const { data, error } = await auth.supabase
    .from("tags")
    .upsert(
      {
        user_id: auth.user.id,
        name: slugToLabel(slug),
        slug,
        color: parsed.data.color,
      },
      { onConflict: "user_id,slug" },
    )
    .select("*")
    .single<Tag>();

  if (error) return jsonError("Could not create the tag.", 500);

  return jsonOk({ tag: data }, 201);
}
