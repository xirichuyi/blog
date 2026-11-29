# Public document rendering

`public_seo.py` serves anonymous home, archive and article HTML on localhost:3007.
Rust on localhost:3006 remains authoritative for metadata, publication status,
password protection and APIs. The renderer does not forward user credentials,
cache content, or serve files. React replaces the initial body after loading.
Raw Markdown HTML is escaped; locked articles get only a password prompt.

Install pinned dependencies from requirements-seo.txt into `/opt/blog-seo/vendor`
(using pip --target or verified pure-Python wheels). Copy
`front/src/lib/site-meta.json` to `/var/www/blog/backend/tools/site-meta.json`.
Install `backend/blog-public-seo.service` in `/etc/systemd/system`, then run
`systemctl daemon-reload` and `systemctl enable --now blog-public-seo`.
The deployment workflow copies metadata and restarts the existing service.

Nginx routes exact `/`, `/articles` and `^/article/[1-9][0-9]*$` to port 3007,
with `proxy_intercept_errors on` and `error_page 500 502 503 504 = @ssr`.
The existing @ssr location uses Rust, with the static shell as its own fallback.
Other routes, APIs and static assets keep their original routing.

Validate with:

```sh
PYTHONPATH=/opt/blog-seo/vendor SEO_META=site-meta.json python3 test_public_seo.py
# From front/, with Playwright installed; checks the public deployment:
node scripts/check-blog-seo.mjs
node scripts/check-tool-seo.mjs
```

The live test checks all published article bodies, missing-article 404, and
home/archive/article browser metadata. Unit tests exercise private-content
redaction even when a fake API provides secret content.

To roll back this deployment, restore Nginx from
`/var/www/blog/frontend/backups/blog-seo-20261130/nginx.conf`, run `nginx -t`
and reload Nginx. Then disable the renderer if desired. Older frontend assets
are retained; the previous entrypoint is in the same backup directory.
