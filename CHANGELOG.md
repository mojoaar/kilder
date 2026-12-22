# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.7.0](https://github.com/mojoaar/kilder/compare/v1.6.0...v1.7.0) (2026-12-22)


### Features

* add admin user creation, source suggestions, retry backoff, app footprint and default width ([09698f6](https://github.com/mojoaar/kilder/commit/09698f613c5bd4549f21085293c93beff3e3dbce))

## [Unreleased]

### Added

- Admin can create verified email/password users from the Users page.
- Users can suggest new sources on the Sources page; admins review suggestions in a dedicated admin page.
- Stale/failing overview banner has a per-source refresh button; failed sources retry with short backoff and DNS lookups get one retry.
- Admin system panel shows the app footprint (app files, media, mail, database).
- Site default content width setting and Narrow/Medium/Wide user width preference.

### Changed

- Landing copy uses hyphens instead of em dashes.
- Width options renamed to Narrow/Medium/Wide; users inherit the site default width until they choose one.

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
