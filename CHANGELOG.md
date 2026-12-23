# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.11.0](https://github.com/mojoaar/kilder/compare/v1.10.1...v1.11.0) (2026-12-23)


### Features

* **admin:** add auto-refresh toggle to admin and source health pages ([1180a7a](https://github.com/mojoaar/kilder/commit/1180a7a33db798817d6ebf252f8c91d05f78606b))
* **admin:** allow editing user display name and avatar ([f8564dd](https://github.com/mojoaar/kilder/commit/f8564dd307046212a7a817e97ae1ff17375d5555))
* **overview:** mark articles read when opening external links ([e77201b](https://github.com/mojoaar/kilder/commit/e77201bb44cae3f70e3ec3cfd104dab1cf9a78d7))
* **seasonal:** add December snow and NYE fireworks effects ([e7a4bf6](https://github.com/mojoaar/kilder/commit/e7a4bf624beefe8f2233e7650c95e1fed0cc417b))
* **settings:** default site content width to wide ([d77e22f](https://github.com/mojoaar/kilder/commit/d77e22f9848b43ed92ff2d5a329f159b8806cb1e))

## [1.10.1](https://github.com/mojoaar/kilder/compare/v1.10.0...v1.10.1) (2026-12-23)


### Bug Fixes

* **overview:** wrap filter rail state tabs and align rail with first article ([895e29b](https://github.com/mojoaar/kilder/commit/895e29bb9cb6407987484e6e77807ead77dfe819))

## [1.10.0](https://github.com/mojoaar/kilder/compare/v1.9.0...v1.10.0) (2026-12-22)


### Features

* **admin:** move source health, custom feeds, and recent runs to /admin/sources ([6f06050](https://github.com/mojoaar/kilder/commit/6f060508e7ab844c239dcaddaa26427f63cc94ef))
* **overview:** move search and filters into a collapsible left sidebar rail ([e028670](https://github.com/mojoaar/kilder/commit/e02867094bc0a997a62ebf4a20f0afa530300405))

## [1.9.0](https://github.com/mojoaar/kilder/compare/v1.8.0...v1.9.0) (2026-12-22)


### Features

* **i18n:** add German, Spanish, Italian, French, Swedish and Norwegian translations ([ebcb53e](https://github.com/mojoaar/kilder/commit/ebcb53e5c8a3e665309a2d00e6d6663db31d104b))

## [1.8.0](https://github.com/mojoaar/kilder/compare/v1.7.0...v1.8.0) (2026-12-22)


### Features

* **admin:** add RSS/Atom feed preview and one-click suggestion approval ([fce2393](https://github.com/mojoaar/kilder/commit/fce2393661322fe1a3ddeaacde27c1af77d51237))
* **auth:** add verified self-service email change in settings ([db2e2d3](https://github.com/mojoaar/kilder/commit/db2e2d3af2688c2e170b531aca97f5d8136277dd))
* **feeds:** support ?tag, ?source, and ?q filters on personal RSS and Atom feeds ([7155559](https://github.com/mojoaar/kilder/commit/7155559f5d59ac97e0080cf84a596ec077bf52a9))
* **items:** add per-user bookmark and read state across web, REST, and MCP ([5f54dc7](https://github.com/mojoaar/kilder/commit/5f54dc76ef7ccf36e5b580ce9eb3707a004cca73))
* **push:** add per-subscription push mute and user quiet hours ([1d712ff](https://github.com/mojoaar/kilder/commit/1d712ff3660caab699a7c6d852b5ebecd0e26d18))
* **subscriptions:** add OPML 2.0 subscription export and import ([8468b5d](https://github.com/mojoaar/kilder/commit/8468b5df6906fb11250ad090be30c1159ed6b39d))


### Bug Fixes

* address whole-branch review findings across i18n, env, RSS, auth, OPML, and item state ([b00c547](https://github.com/mojoaar/kilder/commit/b00c5476164d3630043dc188804bd22512708179))
* **admin:** allow clearing Resend key, validate RSS source URLs, revalidate admin subpages, and cap mail dir ([0c93aab](https://github.com/mojoaar/kilder/commit/0c93aaba3e838004334a35e7ebc4b7f80c42a35c))
* **auth:** enforce active-admin lockouts, block pushes/alerts to banned users, and lock user fields ([c6830ba](https://github.com/mojoaar/kilder/commit/c6830bac8cb5062f17acb64a2789c2ac8c5c5523))
* **db:** add cascading user foreign keys and clean orphaned user rows ([6ec905a](https://github.com/mojoaar/kilder/commit/6ec905ac72e9336459f44700b3e639b1e6cd6aa7))
* **overview:** support relevance/newest/oldest search sorting, float8 rank cursors, and closed-signup CTAs ([ff9d993](https://github.com/mojoaar/kilder/commit/ff9d99310ab742b154fb5e2d0b44547034dac680))
* **security:** block private/http push endpoints and cross-user subscription hijack ([69f2822](https://github.com/mojoaar/kilder/commit/69f282237a5e68f06c5a9028a6d4d8d6abc9a266))
* **security:** protect /api/metrics, allow CORS POST, and keep /api/media read-only ([ef1bbba](https://github.com/mojoaar/kilder/commit/ef1bbba2a183235552daa7a86c9d968f8ca32723))
* **sources:** support Atom 1.0 feeds and keep enriching after redirect duplicates ([0e6956e](https://github.com/mojoaar/kilder/commit/0e6956e5cd11be4dcfd720ec7313c0d47300af75))
* **sources:** use RssFeedOptions type in rss-sources ([efea7fa](https://github.com/mojoaar/kilder/commit/efea7faccf87938786ad0bcc0b30713beec9e5da))
* **stats:** include standalone app files without double-counting data dirs and skip redundant CPU sleep ([c159c64](https://github.com/mojoaar/kilder/commit/c159c6473b70509d04caedebc231a228080e7f99))


### Performance Improvements

* **sources:** coalesce concurrent source runs, bound scheduler/thumbnail concurrency, and wrap stream errors ([e3ae4a3](https://github.com/mojoaar/kilder/commit/e3ae4a39f0f4b857d1a385672ac219394be1317d))
* **sources:** prune expired and excess source items in a single SQL query ([27fd373](https://github.com/mojoaar/kilder/commit/27fd373576f90e5d63921178dd2379c5e0804d73))

## [1.7.0](https://github.com/mojoaar/kilder/compare/v1.6.0...v1.7.0) (2026-12-22)


### Features

* add admin user creation, source suggestions, retry backoff, app footprint and default width ([09698f6](https://github.com/mojoaar/kilder/commit/09698f613c5bd4549f21085293c93beff3e3dbce))

## [1.6.0](https://github.com/mojoaar/kilder/compare/v1.5.0...v1.6.0) (2026-12-22)


### Features

* content width selector, cover images and duplicate fixes ([a3d6941](https://github.com/mojoaar/kilder/commit/a3d6941bcbeacf70567f5fff9bcd030419569a1f))

## [1.5.0](https://github.com/mojoaar/kilder/compare/v1.4.3...v1.5.0) (2026-12-22)


### Features

* redesign landing, add docs examples and syntax highlighting, update README ([58c2c78](https://github.com/mojoaar/kilder/commit/58c2c78f4466f18a73e6ce281422c3d026b6b5f9))

## [1.4.3](https://github.com/mojoaar/kilder/compare/v1.4.2...v1.4.3) (2026-12-22)


### Bug Fixes

* show current version in docs header ([1a82e48](https://github.com/mojoaar/kilder/commit/1a82e4812dc27711ed59619c6e43ca74502cd625))

## [1.4.2](https://github.com/mojoaar/kilder/compare/v1.4.1...v1.4.2) (2026-12-22)


### Bug Fixes

* use real TV2 publication times and merge redirect duplicates in enrichment ([22d25cd](https://github.com/mojoaar/kilder/commit/22d25cdd9d6ec9f2ed246445e54438b14ec90856))

## [1.4.1](https://github.com/mojoaar/kilder/compare/v1.4.0...v1.4.1) (2026-12-22)


### Bug Fixes

* remove duplicated intro text in push notifications and danger zone ([b184796](https://github.com/mojoaar/kilder/commit/b1847966d2b676377fe0069b6ef66496bae14442))

## [1.4.0](https://github.com/mojoaar/kilder/compare/v1.3.0...v1.4.0) (2026-12-22)


### Features

* improve search, add source management, stale indicators and PWA push notifications ([a757591](https://github.com/mojoaar/kilder/commit/a7575916e71f5e28b0004cc41ee4855b45dfeb1f))

## [1.3.0](https://github.com/mojoaar/kilder/compare/v1.2.0...v1.3.0) (2026-12-21)


### Features

* add search, resend verification, failure alerts and pagination totals ([714ffeb](https://github.com/mojoaar/kilder/commit/714ffebe08452c33a2ff84225c29bb5560c6d451))

## [1.2.0](https://github.com/mojoaar/kilder/compare/v1.1.0...v1.2.0) (2026-12-21)


### Features

* add worker container, feed polish, metrics endpoint, pino logging and queue-all action ([480e107](https://github.com/mojoaar/kilder/commit/480e1073b8fc85f17a0e3dd1ebc44dff40cef366))

## [1.1.0](https://github.com/mojoaar/kilder/compare/v1.0.2...v1.1.0) (2026-12-21)


### Features

* add admin user ban/delete and self-service account deletion ([cc34b59](https://github.com/mojoaar/kilder/commit/cc34b597f65d39f42fe9f495b0c1cd1b7921ab74))
* encrypt Resend key, add Postgres rate limits and configurable CORS ([3582e4a](https://github.com/mojoaar/kilder/commit/3582e4a61b699949ab2f37e22039f2d1aaa5b861))


### Bug Fixes

* remove version and coffee link from footer ([9e73503](https://github.com/mojoaar/kilder/commit/9e73503eb3e71e9104ee91f1165935d35cadbe7b))
* restore linked current version in footer ([35945d3](https://github.com/mojoaar/kilder/commit/35945d321205751115823323c6ac5dd940ef1f32))

## [1.0.2](https://github.com/mojoaar/kilder/compare/v1.0.1...v1.0.2) (2026-12-21)


### Bug Fixes

* reject banned sessions, preserve RSS CDATA, localize test email and tighten CSP ([48d9009](https://github.com/mojoaar/kilder/commit/48d90092d409dba596f4a231dc55d321ace86c4d))


### Performance Improvements

* cache request lookups and index item sort and resource samples ([1ce9e1a](https://github.com/mojoaar/kilder/commit/1ce9e1ade9fba9dee0cfec99e912db094cbcb38b))

## [1.0.1](https://github.com/mojoaar/kilder/compare/v1.0.0...v1.0.1) (2026-12-21)


### Bug Fixes

* show tags toggle, role select revert, unknown source guard and API tag/order parity ([b3a10f0](https://github.com/mojoaar/kilder/commit/b3a10f098459d6f3348b46bea0820401a32251ad))

## [1.0.0] - 2026-12-21

### Added

- News scraping pipeline with a broad set of built-in source adapters (HTML listings, RSS feeds and Bing News fallbacks), health tracking, retention and thumbnails.
- Accounts with email verification, password reset, optional TOTP MFA, recovery codes and admin/user roles.
- Per-user source subscriptions with headline or teaser cards.
- Web overview, sources page and settings page.
- Personal RSS 2.0 and Atom feeds with revocable tokens.
- REST API v1 with OpenAPI 3.1 document, scoped API tokens and rate limiting.
- MCP server over Streamable HTTP with the same scoped tokens.
- Admin dashboard with stats, scraper health, users and site settings.
- Public documentation and landing page, English and Danish, dark and light themes.
- Overview auto-refresh: visible tabs re-render every minute so newly scraped articles appear without reloading.
- Installable PWA, service worker offline shell, SEO metadata, sitemap and robots.
- Docker image, Docker Compose deployment, CI and release automation.

[0.1.0]: https://github.com/mojoaar/kilder/releases/tag/v0.1.0
