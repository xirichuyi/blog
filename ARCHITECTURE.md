# Architecture rules

This file records the boundaries that keep the blog deployable and prevent API
implementations from drifting apart.

## HTTP API

- `/api` is the only backend API prefix.
- Every JSON response uses `ApiResponse<T>`: `{ code, message, data }`.
- Resource routes are canonical REST routes such as `/posts` and
  `/admin/posts/:id`. Do not add parallel legacy aliases or a second response
  format.
- The frontend sends all API traffic through `front/src/services/http.ts`.
  Admin authentication is added by `front/src/services/admin.ts`; feature code
  does not create another HTTP client.
- There is no separate admin site. The owner signs in by clicking the home
  avatar (Google) and edits in place on the public pages: articles on their own
  reading page (`?edit`, new ones at `/article/new`), and books, projects, the
  changelog and the profile from small owner-only actions on those pages.
  Editing code lives in `front/src/components/owner/` and is lazy-loaded, so
  visitors never download it. `/admin/*` redirects to `/`.
- Sign-in may return only to a lowercase site path or a book reader path
  (`sign_in_return_path` in `auth_handler.rs`); failures come back as
  `?auth_error=` on that page.
- Admin routes accept only the Google sign-in session cookie. There is no
  static admin token; deployment checks sign a ten-minute session with
  `backend/scripts/issue_admin_session.py` from the production `.env`.
- The backend listens on `127.0.0.1` behind nginx. Public rate limits read the
  visitor IP from the last `X-Forwarded-For` hop appended by nginx
  (`$proxy_add_x_forwarded_for`) and trust `CF-Connecting-IP` only when that
  hop is a Cloudflare address.
- File bytes never pass through the API. The browser uploads directly to R2
  from a session created by `/api/admin/uploads`.
- Multipart upload identifiers are kept in browser storage for six days. A
  repeated selection of the same file asks R2 which parts already exist,
  refreshes expired signed URLs, and uploads only missing parts. Explicit user
  cancellation aborts and removes the multipart session.

## Password-protected posts

- A post is public unless `posts.password_hash` is set; locking is per post and
  independent of its status. Only a salted PBKDF2 hash is stored.
- Public responses (`/posts`, `/posts/:id`, RSS, injected SEO meta) go through
  `Post::redacted()`: a locked post keeps its title, cover, category and tags,
  and loses its body and image list. Public search does not match locked bodies.
- `POST /api/posts/:id/unlock` trades the password for the full post. Failed
  attempts are limited per visitor IP. Any new public surface that returns post
  content must redact locked posts the same way.

## Data ownership

- SQLite stores posts, categories, tags, book metadata, changelog entries and
  the self-hosted project list with the bookmarked sites (`/api/projects`).
- R2 stores images, videos, and ebook files.
- The backend service runs as `www-data`; the database directory and all SQLite
  sidecar files must remain owned and writable by that account.
- The SQLite pool has four connections. The bundled SQLite must stay at 3.51.3
  or later, which has the WAL-reset race fix (`sqlite-bundled` in
  `Cargo.toml`). A transaction that writes starts with `begin_write`
  (`BEGIN IMMEDIATE`): with several connections, a deferred transaction that
  reads and then writes fails with "database is locked" instead of waiting.

## Deployment invariants

- Pull requests run frontend and backend checks. Pushes to `main` deploy.
- Deployments are serialized by the workflow concurrency group.
- Before a backend swap, the workflow checks the R2 browser upload preflight,
  creates and validates an online SQLite backup, and retains seven backups in
  `/var/backups/chuyi-blog`.
- The previous binary and systemd unit are retained. A failed readiness or
  integration check restores them automatically.
- Readiness opens a write transaction and rolls it back. Liveness only proves
  that the process is serving HTTP.
- Database migrations must remain compatible with the previous binary so the
  automated binary rollback is safe. Destructive schema cleanup belongs in a
  later deploy after old code no longer depends on it.

## Article editor

- Markdown source is the canonical article content. CodeMirror edits that source
  directly; previewing must never parse and serialize it back into stored content.
- Editor preview reuses the public `Markdown` component and its existing media
  styles. Video and gallery directives remain compatible with existing posts.
- Upload insertion positions track document edits while the upload is pending.
- `cd front && npm run test:editor` checks source preservation, toolbar history,
  media rendering, asynchronous image insertion, and narrow-screen layout.
  Install Chromium first with `npx playwright install chromium`.

## Frontend layout (`front/src`)

- `pages/` holds route screens, `pages/tools/` for
  tools. A page's own stylesheet sits next to it (`Books.css`).
- `styles/` holds the shared stylesheet in parts (`theme`, `site`, `base`,
  `article`, `markdown`, `responsive`); `index.css` imports them in the order
  they cascade, so a rule keeps its place when it moves between parts.
- `components/ui/` holds shadcn primitives only.
- Feature components go in `components/<feature>/` (`article`, `books`,
  `owner`, `layout`, `tools`, `giscus`). Only components shared by several
  features stay in the `components/` root. A hook used by one feature sits in
  that feature's folder and is named `useXxx.ts`.
- `providers/` holds app-wide React context providers and their hooks (theme,
  site UI, admin auth).
- `lib/` holds logic without UI; book and reader logic lives in `lib/books/`.
  Shared data files (`projects.json`, `site-meta.json`, `tool-guides.json`)
  stay in `lib/` because the build scripts read them from there.
- `services/` holds API access. All `/api` URLs come from `services/http.ts`.
