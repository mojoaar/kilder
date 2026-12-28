# Kilder

Kilder (Danish for "sources") is a self-hosted news aggregator. It scrapes the
publishers you follow on a schedule, stores the items, and lets each user
subscribe to the sources they care about. Everything you see in the web app is
also available as personal RSS/Atom feeds, a REST API and an MCP server, scoped
to your own subscriptions.

## Screenshots

| Overview | Search and filters |
| --- | --- |
| ![Signed-in overview with item cards](docs/screenshots/overview.webp) | ![Search with highlighted matches](docs/screenshots/search.webp) |
| **Sources** | **Settings** |
| ![Sources page with subscriptions and health](docs/screenshots/sources.webp) | ![Settings with feeds, tokens and notifications](docs/screenshots/settings.webp) |
| **Admin** | **Public landing page** |
| ![Admin dashboard with stats, footprint and settings](docs/screenshots/admin.webp) | ![Public landing page](docs/screenshots/landing.webp) |

## Features

- **Sources:** built-in adapters for many publishers plus custom RSS/Atom
  sources with live feed preview, user source suggestions, and per-source
  retention.
- **Scraping and enrichment:** teasers, real publication times and 640px WebP
  thumbnails, with stale/failing source indicators and one-click refresh.
- **Reading:** list or 2–4 column overview, narrow/medium/wide content widths,
  source/tag filters, bookmarks and read/unread tracking, full-text search with
  relevance ordering and highlighted matches, light/dark themes in four
  palettes, and 8 languages (English, Danish, German, Spanish, Italian, French,
  Swedish and Norwegian).
- **Personal feeds and OPML:** RSS 2.0 and Atom URLs per account with
  `?tag`, `?source` and `?q` filters, rotatable in Settings, plus OPML 2.0
  import and export.
- **REST API and MCP:** personal tokens with scopes and rate limits, an OpenAPI
  3.1 description and a Streamable HTTP MCP server for reading, bookmarks and
  subscriptions.
- **Push notifications:** installable PWA with Web Push for new items,
  per-source mute toggles and configurable quiet hours (requires VAPID keys).

## Quick start

Requires Docker with Compose.

```bash
cp .env.example .env
# edit .env: set APP_URL, POSTGRES_PASSWORD, DATABASE_URL and BETTER_AUTH_SECRET
# (generate a secret with: openssl rand -base64 32)
# set ADMIN_EMAIL to the address that should become the first admin
docker compose up -d
```

Open `http://localhost:3000`, sign up with your `ADMIN_EMAIL` address and
verify the account. The first account signing up with `ADMIN_EMAIL` becomes
admin; without `ADMIN_EMAIL` nobody can reach `/admin`.

The example `.env` uses `EMAIL_TRANSPORT=file`, which needs no external
service: each mail (verification, password reset) is written as JSON to
`MAIL_DIR` (`/data/mail` inside the container). Read the latest one with:

```bash
docker compose exec web sh -c 'ls -t /data/mail/*.json | head -1 | xargs cat'
```

The verification link in that JSON points at `APP_URL`; open it in your
browser. For real delivery set `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY`
and a verified `EMAIL_FROM`.

Migrations and source seeding run automatically at startup. The bundled
Compose file runs a separate `worker` service for the scheduler and sets
`SCHEDULER_ENABLED=false` on `web`; for a single-container deployment run the
web container with the scheduler enabled instead.

To enable push notifications, generate VAPID keys and add them to `.env`:

```bash
npx web-push generate-vapid-keys
# VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
```

Optional settings include `CORS_ORIGINS` (browser access to the API/MCP),
`LOG_LEVEL`, `KILDER_VERSION` (image tag, default `latest`), and Umami
analytics via `UMAMI_SCRIPT_URL` and `UMAMI_WEBSITE_ID`. See
[`.env.example`](.env.example) for the full list.

### Trusted proxies and rate-limit identity

Kilder derives rate-limit identity (auth attempts, sign-ups and invalid API
tokens) from the client IP. Forwarded headers (`x-forwarded-for`,
`x-real-ip`) are trivially spoofable, so Kilder never trusts them by default:
with no `TRUSTED_PROXY_IPS` configured, every request collapses to a single
shared rate-limit bucket (`direct`). That is intentional — it means a shared
bucket that an attacker cannot evade by rotating headers, at the cost of one
global limit for all users.

If Kilder sits behind a reverse proxy you control, set `TRUSTED_PROXY_IPS` to
that proxy's exact IP(s) or CIDR range(s) and Kilder will resolve the client
from the rightmost untrusted hop of `x-forwarded-for`:

```env
TRUSTED_PROXY_IPS=10.0.0.0/8,172.16.0.0/12
```

When trust is enabled, Kilder sanitizes the client-supplied
`x-kilder-client-ip` header on every auth request and only trusts the
forwarded chain up to the configured proxies. Enable it only when the origin
is firewalled so that only the trusted proxy can reach it (direct connections
must be rejected). Forwarded headers alone can never prove who the direct
sender is — trust comes from the network/firewall, not the headers.


## Android app

A native Android companion lives under `apps/android` (Kotlin, Jetpack Compose,
Material 3, Glance widget). It reads the same feed, saved items, sources, tags
and settings as the web app, with search and filters, display styles,
pull-to-refresh, offline caching, sign-in with 2FA, and a home-screen widget.

Install the signed release APK from an `android-vX.Y.Z` GitHub release
(current: [android-v0.4.1](https://github.com/mojoaar/kilder/releases/tag/android-v0.4.1)):

1. Download `Kilder-android-<version>.apk` from
   [GitHub Releases](https://github.com/mojoaar/kilder/releases).
2. Allow installs from your browser, open the APK and confirm installation.
3. Open Kilder, enter your Kilder instance URL (release builds require HTTPS;
   plain HTTP is allowed only in debug builds for localhost/emulator hosts) and
   sign in. Email verification and 2FA work where enabled, and you can switch
   instances from sign-in or Settings.

The app syncs subscriptions, tags, saved items and read state with the same
account as the web app, and supports pull-to-refresh, mark all as read, search
and source, tag, unread and saved filters, Compact/Thumbnail/Cards display
styles with optional teasers and tags, opening articles in an in-app browser
(Custom Tabs) or external browser, an auto-hiding bottom bar,
subscribing/unsubscribing and editing source tags, offline cached reading,
app-only theme palettes and app icon colours, and a resizable scrollable
home-screen widget with optional images and a solid, see-through or transparent
background.

The APK is signed for release, not a Play Store build. Future releases use the
same signing key, so updates install over the old app. Installing a build
signed with a different key requires uninstalling the old app first, which
clears local app data such as the saved session and settings. See the
[Android docs](https://kilder.johansen.foo/docs/android) for usage details.

Build and test from `apps/android` with an Android SDK and JDK 17+:

```sh
cd apps/android
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

To build a signed release APK locally, set `ANDROID_KEYSTORE_PATH`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`,
then run `./gradlew :app:assembleRelease`. The GitHub Android release workflow
reads the keystore from the `ANDROID_KEYSTORE_BASE64` secret plus the same
password and alias secrets.

## Local development

Requires Node 26 and a Postgres 19 database.

```bash
npm install
docker compose up -d db
# create .env with DATABASE_URL=postgres://kilder:kilder@127.0.0.1:5433/kilder
npm run dev
```

Tests use a second database, `kilder_test`, created by the bundled db service
(or set `TEST_DATABASE_URL`). Playwright starts a production server on port
3100 by default; set `APP_URL` to use another port:

```bash
npm test
APP_URL=http://127.0.0.1:3199 npm run test:e2e
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (Next.js + worker bundle) |
| `npm run start` | Start the production build |
| `npm run worker` | Run the scheduler/enrichment worker |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and integration tests (needs Postgres) |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run db:generate` | Generate a Drizzle migration from the schema |
| `npm run db:migrate` | Run migrations manually |
| `npx tsx scripts/screenshots.ts` | Refresh the README WebP screenshots against a demo instance |

## Documentation

In-app documentation lives at `/docs` (and localized paths `/da/docs`, `/de/docs`, `/es/docs`, `/it/docs`, `/fr/docs`, `/sv/docs`, `/no/docs`):

- [REST API](https://kilder.johansen.foo/docs/api) with request/response examples and OpenAPI 3.1 at `/api/openapi.json`
- [MCP server](https://kilder.johansen.foo/docs/mcp) with client examples for OpenCode, Pi and Oh My Pi
- [Feeds](https://kilder.johansen.foo/docs/feeds), [Android app](https://kilder.johansen.foo/docs/android) and [self-hosting](https://kilder.johansen.foo/docs/self-hosting)
- [Source adapters](https://kilder.johansen.foo/docs/adapters)

## Support

If Kilder is useful to you, you can [buy me a coffee](https://www.buymeacoffee.com/mojoaar).

## License

Kilder is released under the [MIT License](LICENSE).

The theme tokens in `src/app/themes/` come from
[rimfrost](https://github.com/mojoaar/rimfrost) (MIT).
