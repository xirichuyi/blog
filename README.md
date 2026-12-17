# Chuyi Blog

Personal blog and content-management application for `blog.chuyi.uk`.

## Structure

- `front/` — React, TypeScript and Vite frontend, including the public site and the owner's in-place editing.
- `backend/` — Rust/Axum API backed by SQLite metadata.
- `backend/tools/gitbook2epub/` — runtime helper used by the GitBook-to-EPUB tool.

Media is stored exclusively in Cloudflare R2. The backend only validates upload requests and signs short-lived R2 URLs; file bytes travel directly between the browser and Cloudflare. Small images use one signed PUT, while videos and ebooks use signed multipart uploads. There is no local `/uploads` storage, upload proxy, or static upload route.

## Development

Frontend:

```bash
cd front
npm ci
npm run dev
```

The Vite development server proxies `/api` to `https://blog.chuyi.uk` by default. Set `VITE_API_TARGET=http://127.0.0.1:3006` to use a local backend.

Backend:

```bash
cd backend
cp .env.example .env
cargo run
```

SQLite migrations run automatically at startup. The database defaults to `backend/data/blog.db`; runtime database files are ignored by Git.

R2 is required in production. Configure `S3_ENABLED=true` and the `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, and `S3_PUBLIC_URL` variables shown in `backend/.env.example`.

The R2 bucket CORS policy must allow `PUT`, `GET`, and `HEAD` from the blog origin, allow the `Content-Type` header, and expose `ETag` so multipart uploads can be completed.
Interrupted multipart uploads retain their completed parts for up to six days.
Selecting the same local file again resumes the upload with fresh signed URLs.

## Checks

```bash
cd front && npm run typecheck && npm run build
cd backend && cargo fmt --all -- --check && cargo clippy --all-targets --locked -- -D warnings && cargo test --locked
```

Pushes to `main` are built and deployed by `.github/workflows/deploy.yml`.
Pull requests run the same build checks without deploying. Runtime boundaries
and rollback requirements are documented in [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Public project discovery

The project list and the bookmarked sites under it (常用网址, `section =
'link'`) are stored in SQLite and edited on the Projects page; the site search
finds both. `front/src/lib/projects.json` is the build-time snapshot of the
projects: the Projects screen shows it until `/api/projects` answers, and `front/scripts/build-seo.mjs` uses
it for the prerendered page. Copy edits back into it when the SEO page should
follow them. `npm run build` generates route-specific HTML
under `dist/__seo/` for `/projects`, `/tools/2fa`, `/tools/gitbook2epub`, and
`/tools/quant`. These documents contain visible public introductions and links
before JavaScript runs; React replaces the initial content when loaded.

Production Nginx uses `try_files $uri /__seo$uri.html @ssr;` in `location /`.
Keep the generic `index.html` separate: article metadata and the dynamic sitemap
continue to come from the Rust backend. Upload assets and `__seo` documents
before activating the new entrypoint, retain old assets for existing clients,
and use directory mode 755 / file mode 644. `scripts/check-seo-live.mjs` (run
from `front/`) checks the public pages in Chromium without account credentials.

Tool titles, descriptions, usage steps and common questions are maintained in
`front/src/lib/tool-guides.json`. Both the initial HTML generator and the React
`ToolGuide` component use this data. Keep the guides in ordinary, expandable
page content; avoid crawler-only copy. Run `node scripts/check-tool-seo.mjs`
from `front/` after deployment to check live metadata, client navigation,
rendered guides and the private monitor's noindex header.
