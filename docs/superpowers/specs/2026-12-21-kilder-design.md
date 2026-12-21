# Kilder — Design

**Date:** 2026-12-21
**Status:** Approved

## Intent

Kilder (Danish for "sources") is a self-hosted news aggregator. It scrapes a set of
news sources on a schedule, stores the items, and lets each user subscribe to the
sources they care about.

The owner uses it daily as one overview of the news. Other applications — kinfolk
first — pull the same material through feeds, a REST API, and MCP. One scraper
with adapters and health tracking, many consumers.

## Goals (v1)

- Scrape and store news items with title, link, teaser and thumbnail.
- Per-user subscriptions, with a per-subscription choice of headline or teaser cards.
- Accounts: signup, email verification (Resend), login, password reset, optional
  TOTP MFA with recovery codes, roles `admin` and `user`.
- Outputs, all scoped to the caller's subscriptions:
  - responsive, installable PWA web UI
  - personal RSS 2.0 and Atom 1.0 feeds
  - REST API v1 with an OpenAPI 3.1 document
  - MCP server (Streamable HTTP, bearer token)
- `/admin`: stats, scraper health and monitoring, users, site configuration.
  Alerts live in `/admin` only; email notifications can come later.
- `/docs`: public documentation — how it works, self-hosting, API reference,
  MCP and feed usage.
- Theming from johansen.foo's terminal look on top of rimfrost tokens; dark,
  light and system modes; four rimfrost themes (fjord default).
- Full i18n: English and Danish (UI, emails, validation, SEO metadata, docs).
- Deployment with Docker Compose, image published to GHCR from GitHub.
- Semver, Keep a Changelog, release automation.
- Current package versions, verified online when the design was written.

## Non-goals (v1)

- AI summaries.
- Email or push notifications.
- OAuth for API/MCP (bearer tokens only).
- A full-text search engine (simple `q` filter on title/teaser only).
- Social features.
- Multi-replica scaling (single web instance; in-process scheduler and
  in-memory rate limiting).
- Native apps.

## Constraints

- Next.js App Router, deployed as a standalone Node server in Docker.
- One Postgres database, migrations applied at server boot.
- Scraped HTML is never rendered; only plain text is stored and displayed.
- Users start with no subscriptions and are prompted to pick sources.
- RSS/Atom always carry title, teaser and thumbnail; the headline/teaser choice
  applies to web cards only.
- Package versions are pinned to the versions verified online on 2026-12-21
  (recorded in the implementation plan).

## Architecture

### Stack

- Next.js 16.5.3 (App Router, `proxy.ts`, `instrumentation.ts`), React 19.3.1,
  TypeScript, Tailwind CSS 4.3.5.
- Postgres 19 (`postgres:19-alpine`), Node 26 LTS (`node:26-alpine`).
- Drizzle ORM + drizzle-kit, `postgres` driver.
- Better Auth (email/password, email verification, two-factor TOTP, admin
  plugin) with the Drizzle adapter. Fallback if it fights Next 16: kinfolk's
  own scrypt + session pattern extended with TOTP.
- next-intl with locale-prefixed routes (`/` English, `/da` Danish).
- Cheerio + fast-xml-parser for scraping, sharp for thumbnails, zod for
  validation, `feed` for RSS/Atom, `@modelcontextprotocol/sdk` for MCP.
- vitest for unit/integration tests, Playwright for e2e.

### Modules

- `src/server/auth` — Better Auth configuration, session lookup, guards.
- `src/server/email` — transport (`resend` or `file`) and translated templates.
- `src/server/settings` — site settings stored in Postgres with defaults.
- `src/server/sources` — adapters, fetch/SSRF guard, scrape pipeline, enrichment,
  thumbnails, retention, health, scheduler.
- `src/server/items`, `src/server/subscriptions` — read models for users.
- `src/server/api` — tokens, authentication, rate limiting, route contracts,
  OpenAPI generation.
- `src/server/feeds` — feed tokens and RSS/Atom rendering.
- `src/server/mcp` — MCP server factory.
- `src/app/[locale]` — localized pages; `src/app/api`, `src/app/feeds` — non-localized endpoints.

### Data model

Better Auth tables: `user`, `session`, `account`, `verification`, `two_factor`.
`user` gains `locale`, `theme`, `theme_mode` (additional fields).

Application tables:

- `sources` — id, key (unique), name, url, enabled, last_ok_at, last_error,
  consecutive_failures, created_at, updated_at. Seeded from the adapter registry.
- `items` — id (uuid), source_id, title, url, canonical_url, section,
  published_at, teaser, image_key, first_seen_at. Unique `(source_id, canonical_url)`.
- `subscriptions` — user_id, source_id, display_mode (`headline` | `teaser`),
  created_at. Primary key `(user_id, source_id)`.
- `api_tokens` — id, user_id, name, token_hash (unique), prefix, scopes,
  last_used_at, revoked_at, created_at.
- `feed_tokens` — user_id (pk), version (int), rotated_at. The URL token is
  derived as `kf_<userId>_<hmac>` using `BETTER_AUTH_SECRET` and the version, so
  nothing secret is stored and regenerating just bumps the version.
- `settings` — key, value (jsonb), updated_at.
- `scrape_runs` — id, source_id, started_at, finished_at, status (`ok` | `failed`),
  item_count, new_count, error, duration_ms.

### Auth and roles

- Better Auth email/password with `requireEmailVerification`.
- Signup collects name, email, password; locale comes from the page locale and is
  stored on the user. Verification and password-reset emails are rendered in the
  user's locale.
- `ADMIN_EMAIL` env promotes the matching account to `admin`; admins can
  promote/demote other users. The last admin cannot be demoted.
- Registration can be closed in site settings.
- MFA is opt-in per user: enable TOTP from settings (QR rendered locally),
  verify a code, receive recovery codes, disable with password. Sign-in asks for
  the second factor when enabled.
- Email transport: Resend when `RESEND_API_KEY` is set and transport is `resend`;
  `file` transport writes each message as JSON into `MAIL_DIR` for development
  and e2e tests. Verification email links to the app URL; Better Auth handles
  the token and redirects to the verify page.

### API tokens

- Prefix `kilder_pat_`, shown once, stored as sha256 hash.
- Scopes: `read:me`, `read:sources`, `read:items`, `write:subscriptions`.
- One token type authenticates both REST and MCP.
- Rate limit: 60 requests/minute per token, in memory, with
  `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` headers.
- Errors: `{ "error": { "code": "...", "message": "..." } }`.

### REST API v1

- `GET /api/v1/me`
- `GET /api/v1/sources`
- `GET /api/v1/subscriptions`
- `PUT /api/v1/subscriptions/:sourceKey` (body `{ displayMode? }`)
- `DELETE /api/v1/subscriptions/:sourceKey`
- `GET /api/v1/items` — `source`, `since`, `q`, `cursor`, `limit` (default 30, max 100)
- `GET /api/v1/items/:id`
- Items are restricted to sources the caller subscribes to; the item shape
  includes `imageUrl` as an absolute URL.
- OpenAPI 3.1 at `/api/openapi.json`, rendered in `/docs`.
- `GET /api/health` for Compose healthchecks.

### Feeds

- `GET /feeds/:token/rss.xml` and `GET /feeds/:token/atom.xml`.
- Token is per user, derived (HMAC with the app secret) and shown in settings;
  regenerating bumps the stored version, so the old token stops working.
- Contains up to 100 newest retained items from the user's subscribed sources.
- Autodiscovery `<link rel="alternate">` tags in the page head.
- Feed titles and dates in the user's locale.

### MCP

- `POST /api/mcp` — stateless Streamable HTTP, bearer API token.
- Tools: `list_sources` (`read:sources`), `list_subscriptions` (`read:me` or
  `read:sources`), `subscribe_source` and `unsubscribe_source`
  (`write:subscriptions`), `list_items` and `get_item` (`read:items`).
- Tool results are JSON text content with the same shapes as the REST API.

### Scraping and health

- Nine adapters ported from kinfolk with their saved HTML fixtures: bbc,
  aljazeera, cnn, dr, tv2, apnews, reuters, guardian, tv2ostjylland. AP News,
  Reuters and Guardian use Google News RSS search as kinfolk does.
- Scheduler ticks every 60 seconds and runs sources whose last run is older than
  `scrapeIntervalMinutes` (default 10). Single instance, guarded against
  duplicate loops in dev.
- Fetch: 10 second timeout, 2 MB cap, fixed user agent, http/https only, private
  and loopback addresses blocked.
- A run fails when parsing throws, returns zero items, or items fail the shape
  check (missing title or non-http(s) URL). Failed runs keep existing items.
- Enrichment: teaser/thumbnail from the listing when present; otherwise a
  best-effort article-page fetch for `og:description` / `og:image` / meta
  description, capped per run. Missing enrichment is not a failure; the Google
  News link is kept as is.
- Thumbnails: download with the same limits, validate image type, resize with
  sharp to WebP (max 640px wide), store under `MEDIA_DIR/<key>.webp`, serve at
  `/api/media/<key>` with immutable cache headers, delete with the item.
- Retention: per source, default 7 days and max 50 items, configurable in site
  settings; pruned after each successful run, media deleted too.
- Health: `scrape_runs` keeps 30 days; source rows carry `last_ok_at`,
  `last_error`, `consecutive_failures`. Staleness (no successful run within
  3× the interval) is shown to users and admins. `/admin` lists health, recent
  runs and a "Run now" action per source.

### Web UI

- Terminal aesthetic from johansen.foo: `~/kilder` brand, `//` section
  eyebrows, monospace accents, numbered cards, self-hosted IBM Plex Mono and
  IBM Plex Sans.
- Rimfrost tokens copied as CSS; role variables mapped per theme/mode; inline
  script applies `data-k-theme` and `data-k-mode` before paint; cookie
  `kilder_theme` plus user profile fields; system mode follows
  `prefers-color-scheme`.
- Pages under `[locale]`: landing (logged out) / overview (logged in), sources,
  settings, admin, docs (+ api, mcp, feeds, self-hosting, adapters), login,
  signup, verify-email, forgot-password, reset-password, offline.
- Overview: subscribed items newest first, source filter chips, thumbnail,
  title or teaser per subscription, source name and relative time; empty state
  links to sources.
- Sources: all enabled sources with subscribe toggle and headline/teaser select.
- Settings: profile, password, MFA, API tokens, feed URLs (regenerate),
  appearance.
- Admin: stats cards, source health with Run now, recent runs, users with role
  toggle, site settings form (site name, registration open, scrape interval,
  retention, default theme, source enabled).
- Public landing and docs carry metadata, canonical, hreflang alternates, OG
  image, JSON-LD; private routes are `noindex`.

### PWA and SEO

- `manifest.ts` with icons generated by a sharp script; theme colors; standalone.
- `public/sw.js`: offline fallback page, static asset cache; never caches API,
  feeds, or authenticated HTML.
- `sitemap.ts` and `robots.ts`; sitemap lists landing and docs in both locales.
- `opengraph-image.tsx` generated with `next/og`.

### Deployment and release

- Multi-stage Dockerfile on `node:26-alpine`, standalone output, non-root user,
  media volume at `/data/media`.
- `docker-compose.yml`: `web` (published image `ghcr.io/mojoaar/kilder`, or
  build) + `db` (`postgres:19-alpine`, loopback-only port, named volumes for
  database and media), healthchecks, `.env.example`.
- Migrations run at boot from `instrumentation.ts`.
- GitHub Actions: CI (Postgres service, lint, typecheck, test, build, Playwright)
  and release (release-please on main; on `v*` tags build and push multi-arch
  image to GHCR with semver tags).
- Version shown in the footer from `package.json`.

### Testing

- Unit: env parsing, i18n message key parity, URL canonicalization, adapters
  against fixtures, scrape validation/health rules, retention, settings,
  tokens, rate limit, feed rendering and escaping, OpenAPI document.
- Integration against Postgres: auth flows, subscriptions, items queries, REST
  handlers, MCP tool calls, feed tokens.
- E2E (Playwright): signup with verification through the file mail transport,
  empty state, subscribe, headline/teaser switch, feeds, API token creation and
  REST call, MCP call, admin health and settings, language and theme switch.

## Left to the builder

Exact file layout, function names and test names are fixed in the implementation
plan (`docs/superpowers/plans/2026-12-21-kilder.md`).
