import { getAuthContext } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { appUrl } from "@/lib/env";
import { forbiddenCrossOrigin, isSameOriginRequest, jsonError, jsonOk, parseBody } from "@/lib/api";
import { byoInitSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const BYO_PENDING_COOKIE = "mv_byo_pending";
const PENDING_TTL_SECONDS = 600;

/**
 * Stage the user's own X developer-app credentials for a BYO OAuth handshake.
 *
 * The secret never touches the database here: it is sealed into an HttpOnly
 * cookie for ten minutes, then re-encrypted into the OAuth state cookie by
 * /api/x/oauth/start and finally persisted in the token vault after a
 * successful callback.
 */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return forbiddenCrossOrigin();

  const auth = await getAuthContext();
  if (!auth) return jsonError("Sign in to connect an X account.", 401);

  const parsed = await parseBody(request, byoInitSchema);
  if (!parsed.ok) return parsed.response;

  const { clientId, clientSecret } = parsed.data;

  const response = jsonOk({ redirectUrl: "/api/x/oauth/start?mode=byo" });
  response.cookies.set(
    BYO_PENDING_COOKIE,
    encryptSecret(JSON.stringify({ clientId, clientSecret })),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: appUrl().startsWith("https://"),
      path: "/api/x",
      maxAge: PENDING_TTL_SECONDS,
    },
  );

  return response;
}
