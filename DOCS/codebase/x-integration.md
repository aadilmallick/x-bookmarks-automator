# X integration

MarkVault reads bookmarks through the X API v2 using OAuth 2.0 with PKCE. This
chapter covers the handshake, the two auth modes, token lifecycle, the bookmarks
endpoint, the sync algorithm, media archival, and how each failure surfaces.

Code: `src/lib/x-oauth.ts` (protocol), `src/lib/oauth-state.ts` (handshake state),
`src/lib/x-tokens.ts` (vault + refresh), `src/lib/x-api.ts` (HTTP client),
`src/lib/sync.ts` (engine), `src/lib/media.ts` (archival).

---

## 1. OAuth 2.0 with PKCE

### Scopes

```ts
export const X_SCOPES = ["tweet.read", "users.read", "bookmark.read", "offline.access"] as const;
```

| Scope | Needed for |
| --- | --- |
| `tweet.read` | Reading the tweets inside the bookmarks list |
| `users.read` | `/2/users/me` — resolving the numeric id and profile |
| `bookmark.read` | The bookmarks endpoint itself |
| `offline.access` | **Issues the refresh token.** Without it, X gives an access token that expires in ~2 hours and no way to renew; the connection silently dies. |

Nothing requests write scopes. MarkVault never posts, likes, or deletes on X.

### Authorization URL

```ts
url.searchParams.set("response_type", "code");
url.searchParams.set("client_id", clientId);
url.searchParams.set("redirect_uri", redirectUri);
url.searchParams.set("scope", X_SCOPE_STRING);
url.searchParams.set("state", state);
url.searchParams.set("code_challenge", codeChallenge);
url.searchParams.set("code_challenge_method", "S256");
```

- `redirect_uri` is `<NEXT_PUBLIC_APP_URL>/api/x/oauth/callback` and must be
  registered verbatim on the X developer app. A trailing-slash difference is a
  hard failure at X.
- `state` is `randomBytes(24).toString("base64url")`.
- PKCE verifier is `randomBytes(32).toString("base64url")` (43 chars), challenge
  is its SHA-256 in base64url.

### Token exchange

`POST https://api.x.com/2/oauth2/token` with
`application/x-www-form-urlencoded`:

```
grant_type=authorization_code
code=<code from query>
redirect_uri=<same as the authorize call>
code_verifier=<from the state cookie>
```

Client authentication depends on whether a secret exists:

| Client type | How it authenticates | Body |
| --- | --- | --- |
| Confidential (platform app, BYO app) | `Authorization: Basic base64(client_id:client_secret)` | No `client_id` |
| Public (no secret) | — | `client_id=<id>` |

Sending both is rejected by X, which is why `postToken()` only adds `client_id`
when `clientSecret` is absent.

Response shape (validated, not trusted):

```ts
{ access_token: string; refresh_token: string; expires_in: number; scope?: string; token_type?: string }
```

A payload missing any of the first three raises `XOAuthError` rather than being
stored.

### Revocation

`POST https://api.x.com/2/oauth2/revoke` with
`token=<refresh_token>&token_type_hint=refresh_token` (and Basic auth for
confidential clients). `revokeXToken()` returns a boolean and **never throws** —
disconnecting a user must succeed locally even if X is unreachable.

---

## 2. Dual mode: platform app vs BYO app

Both modes run the identical PKCE state machine; only the client credentials
differ.

| | Platform (default) | BYO (`auth_mode = 'byo'`) |
| --- | --- | --- |
| Credentials | `X_PLATFORM_CLIENT_ID` / `X_PLATFORM_CLIENT_SECRET` | User's own `client_id` + `client_secret` from console.x.com |
| Who pays for X reads | MarkVault | The user's X developer account |
| Per-run read cap | 800 (`PLAN_LIMITS.pro.maxBookmarksPerSync`) | None (`Number.MAX_SAFE_INTEGER` in `syncBudget`) |
| Secret storage | Env only | `x_connection_secrets.encrypted_byo_client_secret` (AES-GCM) |
| Non-secret id | Env only | `x_connections.byo_client_id` (plain, needed to render "using your own app") |
| Redirect URI the user must register | — | `<NEXT_PUBLIC_APP_URL>/api/x/oauth/callback` |

### Why dual mode exists

X moved to pay-per-use credits with an app-wide read ceiling. A heavy user
syncing thousands of bookmarks through the platform app would cost more than a
$5/month subscription brings in and would consume the shared app allowance. BYO
shifts both the bill and the rate limit to the user's own developer account, while
keeping the exact same UX after the initial form.

### How the BYO secret survives the redirect

```
POST /api/x/connections/byo/init  { clientId, clientSecret }
   → validate (Zod)
   → encrypt { clientId, clientSecret } into cookie "mv_byo_pending" (10 min)
   → return { redirectUrl: "/api/x/oauth/start?mode=byo" }

GET /api/x/oauth/start?mode=byo
   → read + decrypt "mv_byo_pending"
   → build OAuthStatePayload { state, codeVerifier, mode: "byo", clientId, encryptedClientSecret }
   → encrypt that whole payload into "mv_x_oauth_state"
   → delete "mv_byo_pending"
   → 302 to x.com

GET /api/x/oauth/callback
   → decrypt "mv_x_oauth_state", compare state
   → exchange code using clientId + decrypted clientSecret
   → persist tokens and (first time only) the BYO secret
```

The secret never appears in a URL, a log line, or the database in plaintext.

---

## 3. Token lifecycle

### Storage

```
x_connection_secrets
  encrypted_access_token   = AES-256-GCM(access_token)
  encrypted_refresh_token  = AES-256-GCM(refresh_token)
  encrypted_byo_client_secret = AES-256-GCM(secret) | null
  token_expires_at         = now + expires_in
```

### Refresh

```ts
// src/lib/x-tokens.ts
if (!isTokenExpired(stored.expiresAt)) return { accessToken: stored.accessToken, refreshed: false };
const tokens = await refreshAccessToken({ ...client, refreshToken: stored.refreshToken });
await persistCredentials({ admin, connectionId: connection.id, tokens });
```

Rules that matter:

1. **Two-minute safety margin.** `isTokenExpired` returns true when the token
   expires within 120 seconds, so a token cannot die between the check and the
   HTTP call.
2. **Rotation is mandatory to persist.** X invalidates the old refresh token the
   moment it issues a new pair. If `persistCredentials` fails, the connection is
   dead and the user must re-authorize. This is why persistence is awaited before
   the first API read, not after the sync.
3. **Refresh tokens never log.** Nothing in the codebase writes token values to
   logs; failures log only the error message.
4. **Admin client only.** The vault is read/written through `getAdminSupabase()`
   because the table has no policies.

### 401 mid-run

A token can be revoked (user removes app access) between the freshness check and
the read. `syncConnection` catches `XApiError` with `code === "unauthorized"`
exactly once per run, forces a refresh, and retries the page. A second 401 is
propagated.

---

## 4. Bookmarks endpoint

```
GET https://api.x.com/2/users/{id}/bookmarks
```

Query parameters sent by `fetchBookmarksPage()`:

| Param | Value |
| --- | --- |
| `max_results` | 1–100, clamped (`MAX_BOOKMARKS_PER_PAGE = 100`) |
| `pagination_token` | `meta.next_token` from the previous page |
| `expansions` | `author_id,attachments.media_keys` |
| `tweet.fields` | `created_at,entities,public_metrics` |
| `user.fields` | `name,username,profile_image_url` |
| `media.fields` | `url,preview_image_url,type,alt_text` |

`expansions` is what turns a list of author ids and media keys into usable rows:
without it, `includes.users` and `includes.media` are empty and every bookmark
would have `author_handle = "unknown"`.

Response (the parts used):

```ts
{
  data?: XTweet[];                 // id, text, author_id, created_at, entities, attachments
  includes?: { users?: XUser[]; media?: XMediaObject[] };
  meta?: { result_count?: number; next_token?: string };
}
```

### Mapping to a row

`mapTweetToRow()`:

| Output | Source |
| --- | --- |
| `author_handle`, `author_name`, `author_avatar` | `includes.users[author_id]`; avatar upsized `_normal` → `_400x400` |
| `external_urls` | `entities.urls[].expanded_url` (never the `t.co` shortlink), deduped, max 8 |
| `media_items` | `attachments.media_keys` → `includes.media`, max 4 |
| `tweet_created_at` | `created_at` normalised to ISO |
| `bookmarked_order` | position within the run |

Media typing is narrowed to `photo | video | animated_gif | unknown`; for video
and GIFs, `preview_url` is the still frame, since X does not serve the video file
in this response.

### Rate limits

`XApiError` carries `code`, `status`, and `retryAfterSeconds` (from the
`x-rate-limit-reset` header). `sync.ts` surfaces the error message and writes it
to `x_connections.last_error`. There is no automatic backoff loop: a 429 fails the
run, leaves `sync_status = 'error'`, and the user retries. That is deliberate —
automatic retries against a metered API are how budgets disappear.

---

## 5. Sync algorithm

```
1. Load connection            (user-scoped; not found → SyncError "not_found")
2. Load profile → limits      limitsFor(profile) → free or pro
3. Mark sync_status = syncing
4. storedCount = count(bookmarks where connection_id)
5. budget = syncBudget({ limits, storedCount, authMode })
      free : min(100, 100 - stored)
      pro platform : min(800, Infinity)
      pro byo : min(MAX_SAFE_INTEGER, Infinity)
      budget <= 0 → SyncError "plan_limit"
6. credentials = loadCredentials(admin)            // vault
7. accessToken = ensureFreshToken(...)             // may rotate + persist
8. cursor = full ? undefined : connection.sync_cursor
9. loop while scanned < budget:
      a. fetchBookmarksPage(accessToken, x_user_id, cursor, maxResults=min(100, budget-scanned))
      b. page empty            → stop "complete"
      c. existing = select x_tweet_id where connection_id and x_tweet_id in page
      d. !full and all page ids already stored → stop "incremental_stop"
      e. for each new tweet:
            if Pro: archive media → Storage
            map row, scanned++
      f. upsert rows onConflict (connection_id, x_tweet_id) ignoreDuplicates
      g. scanned >= budget → stop "cap_reached"
      h. cursor = meta.next_token; none → stop "complete"
10. sync_status = idle, last_synced_at = now, sync_cursor = cursor, last_error = null
11. on any throw: sync_status = error, last_error = message.slice(0, 500), rethrow
```

### Why it stops early

- **`incremental_stop`** — the newest page is entirely known. Because X returns
  newest-first, everything older is already stored, so further pages would be
  paid reads that write nothing.
- **`cap_reached`** — the plan budget ran out. `sync_cursor` is preserved so the
  next run continues instead of restarting.
- **`complete`** — X returned an empty page or no `next_token`.

### Idempotency

`unique (connection_id, x_tweet_id)` plus `ignoreDuplicates: true` means a
re-run, a double-click, or two tabs racing all converge on the same rows. No
application-level "already synced?" bookkeeping is required for correctness; the
`existing` pre-query is purely a cost optimisation.

### Failure modes

| Symptom | Cause | Where it shows | Recovery |
| --- | --- | --- | --- |
| `401` then success | Access token revoked but refresh valid | Transparent; run continues | none |
| `401` twice | Refresh token revoked / app access removed | `sync_status = error`, `last_error` | Reconnect the X account |
| `429` | Rate limit / read quota | error row | Retry later |
| `plan_limit` (HTTP 402) | Free tier cap reached | `last_error` | Upgrade to Pro |
| `no_credentials` (HTTP 404) | Vault row missing (cascade after delete, or failed persist) | `last_error` | Reconnect |
| Media not archived | Download failed, > 8 MB, or non-image | `media_items[].storagePath = null`; original URL kept | none needed |
| `EncryptionError` | `TOKEN_ENCRYPTION_KEY` changed/lost | error row | Reconnect every account |

---

## 6. Media archival

Goal: a saved image survives the author deleting the tweet.

```ts
const sourceUrl = item.type === "photo" ? (item.url ?? item.previewUrl) : item.previewUrl;
const response = await fetchImpl(sourceUrl, { signal: AbortSignal.timeout(10_000) });
const bytes = new Uint8Array(await response.arrayBuffer());
if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) → skip
const storagePath = `${userId}/${tweetId}/${item.mediaKey ?? `media-${index}`}.${ext}`;
await admin.storage.from("bookmark-media").upload(storagePath, bytes, { contentType, upsert: true, cacheControl: "31536000" });
```

| Limit | Value | Why |
| --- | --- | --- |
| Per asset | 8 MB | Below the bucket's 10 MB cap, leaves headroom |
| Per tweet | 4 items | Matches X's own attachment limit |
| Timeout | 10 s | A slow CDN must not stall a sync |
| Extension | from `Content-Type`, else URL | X sometimes serves `image/jpeg` with no extension |
| Plan | Pro only | Storage and bandwidth are a platform cost |

Failures are non-fatal by design: the bookmark is still written with its original
`url`/`previewUrl`, so the post is never lost because an image 404'd.

Reads use short-lived signed URLs (`signedMediaUrl()`, 10 minutes) because
`bookmark-media` is private. Deleting a bookmark can call `deleteTweetMedia()` to
remove the `{userId}/{tweetId}/` prefix.

---

## 7. Local testing against X

| Goal | Approach |
| --- | --- |
| Exercise the protocol without X | `fetchImpl` injection on every function in `x-oauth.ts`, `x-api.ts`, `media.ts`, `sync.ts` |
| Real handshake | Register `http://localhost:3000/api/x/oauth/callback` on the X app; `X_PLATFORM_CLIENT_ID`/`SECRET` in `.env` |
| Real bookmarks read | Requires a real user with bookmarks and an app with `bookmark.read` approved |
| Token refresh | Shorten `token_expires_at` in SQL, then run a sync; watch `x_connection_secrets.token_expires_at` change and both ciphertexts differ |

A full end-to-end X test needs a real X developer account and consent screen
interaction; there is no sandbox mode in the X API. Everything up to the network
boundary is covered by injected fixtures instead.

---

## Cross-references

- Why the state cookie is encrypted → [security.md](./security.md)
- Where connection rows are read → [database.md](./database.md)
- The route that starts the flow → [api.md](./api.md)
