# Frontend

A three-pane workspace rendered by React 19 Client Components on top of a
server-rendered shell. There is no component library and no global state
manager: one `Workspace` component owns the interactive state and passes
callbacks down.

---

## 1. Route map

| Route | File | Rendering | Purpose |
| --- | --- | --- | --- |
| `/` | `src/app/page.tsx` | Server Component | Landing page. Checks `getAuthContext()` to swap the CTA for signed-in visitors. |
| `/login` | `src/app/login/page.tsx` | Server Component (shell) | Sign-in. `?next=` is sanitised to a same-origin path (`/`-prefixed, not `//`) before it is passed to `LoginForm`. |
| `/dashboard` | `src/app/(app)/dashboard/page.tsx` | Server Component, `dynamic = "force-dynamic"` | Loads all first-paint data through the RLS-scoped client, then renders `Workspace`. |
| `/billing` | `src/app/(app)/billing/page.tsx` | Server Component, `dynamic = "force-dynamic"` | Loads the profile plus connection/bookmark counts server-side, then renders `BillingView` with checkout/portal buttons. |
| `/settings` | `src/app/(app)/settings/page.tsx` | Server Component, `dynamic = "force-dynamic"` | The two AI preferences (`AiSettings`, writing through `PATCH /api/profile`) and `AccountDeletion`, which builds a prefilled `mailto:` deletion request from `src/lib/deletion.ts`. The support address and origin are read server-side and passed as props, because `CONTACT_EMAIL` is not exposed to the browser. |
| `/terms` | `src/app/terms/page.tsx` | Static (`○`) | Terms of Service. Public and unauthenticated — required by X's app review and Stripe. Renders `LegalPage` / `LegalSection`. |
| `/privacy` | `src/app/privacy/page.tsx` | Static (`○`) | Privacy Policy. Same shell; states what is collected, which processors see it, retention, and how to request deletion. |
| `/pricing` | `src/app/pricing/page.tsx` | Server Component (`ƒ`, reads the session for the CTA) | Free vs Pro, with the limits from terms §4. Exists so a buyer question has a citable page; owns its own OG card. See [seo.md](./seo.md). |
| `/api/**` | `src/app/api/**` | Route Handlers | See [api.md](./api.md). |

`src/app/layout.tsx` is shared: metadata, viewport theme colours, the
pre-hydration theme script, and the `ToastProvider`.

The two legal pages are the only prerendered routes. They must stay reachable
without a session: neither is in `PROTECTED_PREFIXES`, and both are linked from
the landing-page footer. Their shared chrome and the single support address
live in that component: `LEGAL_CONTACT_EMAIL` is `contactEmail()` from
`src/lib/env.ts`, which reads `CONTACT_EMAIL` with a default, so the two pages
cannot disagree. Because both routes are static, the address is resolved at
build time — changing `CONTACT_EMAIL` requires a redeploy.

Every request is wrapped by `proxy.ts`. It redirects anonymous visitors away from
the `PROTECTED_PREFIXES` list (`/dashboard`, `/billing`, `/settings`) and bounces
authenticated users off `/login`. All three are real pages.

---

## 2. Composition

```
RootLayout  (server)
└─ ToastProvider                      ui/toast.tsx
   ├─ LandingPage
   ├─ LoginPage ──────────────────► LoginForm
   ├─ BillingPage ────────────────► BillingView
   └─ DashboardPage  (server: loads profile, connections, folders, tags,
        │            60 bookmarks, view counts)
        └─ Workspace  (client, owns everything interactive)
             ├─ AccountSwitcher        sidebar/account-switcher.tsx
             ├─ SmartViews             sidebar/smart-views.tsx
             ├─ FolderTree             sidebar/folder-tree.tsx
             ├─ TagManager             sidebar/tag-manager.tsx
             ├─ BookmarkCard[]         bookmark-card.tsx   (+ media-thumb.tsx)
             ├─ DetailPanel            detail-panel.tsx    (right rail)
             ├─ BulkActionBar          bulk-action-bar.tsx (floating)
             ├─ CommandPalette         command-palette.tsx
             ├─ ConnectXDialog         connect-x-dialog.tsx
             ├─ BriefPanel             brief-panel.tsx
             └─ Dialog(s)              ui/dialog.tsx  (disconnect confirm, folder/tag editors)
```

Primitives under `src/components/ui/` (`button`, `input`, `badge`, `avatar`,
`dialog`, `feedback` for `EmptyState`/`Spinner`, `toast`) are hand-rolled so the
design system stays consistent and the bundle stays small.

---

## 3. State ownership

`Workspace` is the single owner of mutable state. Children are controlled: they
receive data plus callbacks and never fetch on their own (except the browser
Supabase client for auth in `LoginForm`).

| State | Owner | Notes |
| --- | --- | --- |
| `connections`, `folders`, `tags` | `Workspace` | Seeded from server props, refreshed after mutations |
| `bookmarks`, `total`, `loading` | `Workspace` | Refetched whenever a filter changes |
| `view`, `query`/`debouncedQuery`, `connectionId`, `folderId`, `tagId` | `Workspace` | The filter tuple |
| `selected`, `focused`, `activeId` | `Workspace` | Multi-select, keyboard cursor, detail panel |
| `brief` (open/text/loading/…) | `Workspace` | Streaming buffer |
| `syncingId`, `busy`, dialogs | `Workspace` | Transient UI |

Deliberate choices:

- **No Redux/Zustand.** One screen, one owner. Props are shallow and callbacks
  are stable (`useCallback`).
- **Server props are the initial value, not the source of truth.** `useState`
  seeds from props and the component re-fetches on filter change.
- **Optimistic updates with rollback.** `patchBookmark` snapshots `bookmarks`,
  applies the patch locally, calls `PATCH /api/bookmarks/:id`, and restores the
  snapshot on failure:

  ```ts
  const snapshot = bookmarks;
  setBookmarks(/* patched */);
  try { const { bookmark } = await apiFetch(...); }
  catch (error) { setBookmarks(snapshot); toast.push(errorMessage(error), "error"); }
  ```

  Filing a card with `1`–`9` therefore feels instant but never lies if the
  request fails.

---

## 4. Data fetching rules

| Situation | Where the fetch happens |
| --- | --- |
| First paint | Server Component (`dashboard/page.tsx`) using `createSupabaseServerClient()` — RLS applies, no client round trip, no loading flash |
| Filter/search/pagination change | Client `apiFetch("/api/bookmarks?…")` |
| Mutation | Client `apiFetch` to the relevant route, then local state update and/or `loadBookmarks()` |
| Auth | `getBrowserSupabase()` in `LoginForm` (`signInWithOtp`, `signInWithOAuth`, `signOut`) |
| Redirect to Stripe | `window.location.assign(url)` returned by the API |
| File export | `window.location.assign("/api/bookmarks/export?…")` — the browser handles the download |
| Plan/limits outside a page render | `GET /api/profile` (exists for clients that need refreshed limits; the dashboard and billing page read the profile on the server and do not call it) |

### The one fetch wrapper

`src/components/lib/client-api.ts` centralises three behaviours:

1. `credentials: "same-origin"` and `cache: "no-store"` on every call.
2. **401 → `window.location.assign("/login")`**, so an expired session never
   leaves the UI in a half-broken state.
3. Parsing the shared `{ error }` envelope into a thrown `ApiError`, plus
   `errorMessage()` for toasts.

`streamText()` reads the brief response body with `ReadableStreamDefaultReader`
and invokes `onChunk` per decoded chunk, which is what makes the brief appear to
type itself.

### Debounce and cancellation

```ts
useEffect(() => {
  const timer = setTimeout(() => setDebouncedQuery(query), 300);
  return () => clearTimeout(timer);
}, [query]);
```

Every bookmark request holds an `AbortController` in `abortRef`; the previous
request is aborted before a new one starts, and `AbortError` is ignored so a
cancelled keystroke does not raise a toast.

---

## 5. Design tokens

Defined once in `src/app/globals.css` as CSS custom properties and exposed to
Tailwind v4 via `@theme`:

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--background` | `#f7f7f8` | `#0b0c10` | Page canvas |
| `--foreground` | `#16181d` | `#eceef2` | Body text |
| `--surface` | `#ffffff` | `#13151a` | Cards, panels |
| `--surface-alt` | `#fbfbfc` | `#191c22` | Nested blocks, code chips |
| `--border` | `#e4e4e7` | `#262a33` | Hairlines |
| `--muted` | `#61656e` | `#9aa0ac` | Secondary text |
| `--brand` | `#4f46e5` | `#8b8cf8` | Primary action, active nav |
| `--brand-soft` | `#eef0ff` | `#1c1f38` | Selected tab background |
| `--danger` / `--success` | `#dc2626` / `#047857` | `#f87171` / `#34d399` | Status |

Components reference tokens (`bg-[var(--surface)]`), never raw hex values, so a
theme change is a one-file edit. Utility classes `card` and `muted-text` are
declared with `@utility`.

### Theme switching

`layout.tsx` inlines a synchronous script that reads
`localStorage["markvault-theme"]`, falls back to
`prefers-color-scheme`, and adds `.dark` to `<html>` **before first paint**.
`suppressHydrationWarning` on `<html>` is required because React did not render
that class. `ThemeToggle` flips the class and persists the choice. The
`dark` variant is wired with `@custom-variant dark (&:where(.dark, .dark *))`.

### Typography

`sans` for UI, `font-serif` for headline moments (landing hero, plan price),
`font-mono` for ids, counters, and keyboard hints. Numbers use `tabular-nums` in
stat blocks so counters do not jitter.

---

## 6. Keyboard model

Registered in one `keydown` listener on `window`, which ignores events when the
target is an input, textarea, select, or contenteditable — and when the command
palette is open.

| Key | Action |
| --- | --- |
| `Cmd/Ctrl + K` | Open the command palette (works while typing) |
| `j` / `ArrowDown` | Move the focused card down |
| `k` / `ArrowUp` | Move the focused card up |
| `Enter` | Open the focused card in the detail panel |
| `e` | Toggle archive on the focused card |
| `1`–`9` | File the focused card into the Nth folder |

The focused card is scrolled into view with
`scrollIntoView({ block: "nearest" })`, and each card carries
`id="bookmark-{id}"` for that lookup.

The command palette (`command-palette.tsx`) is a separate dialog with its own
arrow/Enter handling; it exposes navigation, view switching, and search.

---

## 7. Accessibility notes

- Every icon-only button has an `aria-label`; decorative icons are
  `aria-hidden`.
- Section landmarks use `aria-labelledby` (`accounts-heading`,
  `views-heading`), and lists use `aria-current` for the active item.
- The connect dialog implements `role="tablist"` / `role="tab"` with
  `aria-selected`, so mode switching is announced.
- `BulkActionBar` is `role="toolbar"` with a count-bearing `aria-label`.
- `Button` sets `aria-busy` while `loading` and shows a spinner, so a pending
  action is announced rather than being a silent colour change.
- The collection uses `aria-label` per card (`Bookmark by @handle`) instead of
  relying on visual position.
- `:focus-visible` is a global 2px `--ring` outline with offset, so focus is
  never removed.

---

## 8. Layout behaviour

- **Three panes on desktop**: left rail (accounts, smart views, folders, tags),
  centre (toolbar, search, cards), right (detail panel). The detail panel is
  conditional — it only mounts when a card is active.
- **Single column under `lg`**: the left rail becomes an overlay drawer
  (`railOpen`) with a backdrop button labelled "Close sidebar overlay"; the
  detail panel takes over the centre area.
- **Sticky toolbar** with search input (`aria-label="Search bookmarks"`),
  account/folder/tag filter chips, and the view title.
- Long lists render as cards in a responsive grid; the brief panel replaces the
  detail panel rather than stacking.

---

## 9. Known UI gaps

| Gap | Detail |
| --- | --- |
| Fixed page size | `loadBookmarks` always requests `limit=100`. `total` is displayed, but there is no infinite scroll or pager, so a vault with >100 matches shows the first 100. |
| No drag-and-drop | The spec mentions dragging cards onto folders; filing is via the folder dropdown, bulk bar, or `1`–`9`. |
| Brief has no cancel | Once `streamText` starts, the panel shows the output but there is no abort button. |
| Optimistic tag toggle | `toggleTagOnBookmark` updates state before the request and refetches only on failure (full `loadBookmarks`). |
| No `/settings` page | `proxy.ts` protects the path but `src/app/(app)/` only contains `dashboard/` and `billing/`. Account settings live in the billing page and the sidebar today. |
| No component tests | `jsdom` and Testing Library are installed and `vitest.config.ts` would accept `.test.tsx`, but every suite is Node-side logic. |

---

## 10. Adding a UI feature

1. If it needs new data, decide **server vs client**: first paint → loader in
   `dashboard/page.tsx`; interactive → a route under `src/app/api` plus
   `apiFetch`.
2. Extend `Workspace` state rather than introducing a store. Pass data and
   callbacks to a presentational child.
3. Reuse `Button`, `Input`, `Badge`, `Dialog`, `EmptyState`, `Spinner`, and
   `useToast` — do not add a dependency for something `ui/` already covers.
4. Style with tokens (`var(--surface)`, `var(--border)`) so dark mode keeps
   working without extra classes.
5. Add `aria-label`/`aria-current`/`role` where the control is icon-only or
   stateful, and add the shortcut to §6 if it is global.
6. Verify with `bun run typecheck` and `bun run lint`, then in the browser:
   light **and** dark, keyboard-only, and at a narrow viewport.

---

## Cross-references

- Route contracts the client calls → [api.md](./api.md)
- Why 401 handling lives in the wrapper → [security.md](./security.md)
- Verification workflow → [testing.md](./testing.md)
