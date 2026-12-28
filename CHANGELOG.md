# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.16.0](https://github.com/mojoaar/kilder/compare/v1.15.1...v1.16.0) (2026-12-28)


### Features

* **android:** audit remediation and in-app browser ([97c6241](https://github.com/mojoaar/kilder/commit/97c624191e7fd3bed99bb3904653edc1f7acbeae))


### Bug Fixes

* **privacy:** make privacy policy full width ([3ce763a](https://github.com/mojoaar/kilder/commit/3ce763adf26bf747672661312376a35173286794))
* **privacy:** make privacy policy full width ([c3fc2f9](https://github.com/mojoaar/kilder/commit/c3fc2f94f17972128d7950734762c8111aa33755))

## [1.15.1](https://github.com/mojoaar/kilder/compare/v1.15.0...v1.15.1) (2026-12-28)


### Bug Fixes

* **android:** auto-hide bottom bar and place tags in card footer ([69f732e](https://github.com/mojoaar/kilder/commit/69f732efe6b2c3aaff24a9107ee6666cf8877a23))
* **android:** auto-hide bottom bar and place tags in card footer ([ffcbaa6](https://github.com/mojoaar/kilder/commit/ffcbaa6d8b3b323c622137744c84b47563cb19b5))

## [1.15.0](https://github.com/mojoaar/kilder/compare/v1.14.0...v1.15.0) (2026-12-28)


### Features

* **android:** add compact navigation, mark-all-read and widget polish ([ebc89ec](https://github.com/mojoaar/kilder/commit/ebc89ecfad10d5d86ebf2c524794cb1b7c1e66a5))
* **android:** add compact navigation, mark-read and display options ([49ad90e](https://github.com/mojoaar/kilder/commit/49ad90e2e58c57dd1051f29107ba4296aaa42aac))
* **api:** add bulk mark-read endpoint for items ([ce50b81](https://github.com/mojoaar/kilder/commit/ce50b81fc67953277e61a94e99b6542ad61743c5))

## [1.14.0](https://github.com/mojoaar/kilder/compare/v1.13.0...v1.14.0) (2026-12-28)


### Features

* **android:** improve feed filtering, loading and settings ([d570d98](https://github.com/mojoaar/kilder/commit/d570d983bdcd6454a6bc6cb24177e81e3dc4f143))
* **android:** improve feed UX and add privacy policy ([0650274](https://github.com/mojoaar/kilder/commit/0650274602071a18adaa7edf1bd67791af95e28c))
* **web:** add privacy policy page ([6a4d811](https://github.com/mojoaar/kilder/commit/6a4d811395bba56f0b0fc3bf9661b6f5ac088054))

## [1.13.0](https://github.com/mojoaar/kilder/compare/v1.12.0...v1.13.0) (2026-12-28)


### Features

* **android:** add feed cache and sync repository ([d7645a0](https://github.com/mojoaar/kilder/commit/d7645a045db0b7b2d5fcf09e61c530b4ea7010cd))
* **android:** add feed with filters, refresh, and display styles ([1bfface](https://github.com/mojoaar/kilder/commit/1bfface617816c5f9e8379cba05063f27b0a7a3e))
* **android:** add Kilder Android app with signed release pipeline ([79ac7f7](https://github.com/mojoaar/kilder/commit/79ac7f7ce8a7ffbe42b3da203e0c03c490ddd399))
* **android:** add Kilder API client and secure session store ([f1c1ace](https://github.com/mojoaar/kilder/commit/f1c1ace69a8cb56603f4b0ac2cef86955aab05d6))
* **android:** add Kilder list widget and refresh worker ([1e77c8e](https://github.com/mojoaar/kilder/commit/1e77c8ebe0a4b39ad6b93ca8f646e7937d4bf7b7))
* **android:** add onboarding and native sign-in flow ([6aa4c9e](https://github.com/mojoaar/kilder/commit/6aa4c9e30a12859091e9fcb6346e3b4f7f6407b2))
* **android:** add sources and settings screens ([52d47b3](https://github.com/mojoaar/kilder/commit/52d47b3f63204c1c5b3144665bc277295039983e))
* **android:** scaffold Kilder Android app settings and theme ([e0e2248](https://github.com/mojoaar/kilder/commit/e0e2248a21affc535973b1522e2ea3e6aeb007e0))
* **api:** accept native session bearer tokens ([a796ab2](https://github.com/mojoaar/kilder/commit/a796ab2a0563968d2d981eb0bc08188876cb5915))


### Bug Fixes

* **android:** address final review findings ([cf57538](https://github.com/mojoaar/kilder/commit/cf57538010a7fce1fbcfaef8d90f5f0c6a27ea64))
* **android:** bound image downsample and tolerate disk cache read errors ([a4d40e6](https://github.com/mojoaar/kilder/commit/a4d40e6257085a21c2b12d35e79e93969287db15))
* **android:** fix auth screen contrast ([3c27cfb](https://github.com/mojoaar/kilder/commit/3c27cfba8a9a88e687eb9910f9e6e11a4c411e5e))
* **android:** keep sign-in secrets and 2FA state out of saved state ([365ba7f](https://github.com/mojoaar/kilder/commit/365ba7f051af0756a40157a8a1bdee8a1bd0e781))
* **android:** keep widget settings in sync during Glance sessions ([b83a1b0](https://github.com/mojoaar/kilder/commit/b83a1b04662545ff1573a2eb1d9c734281281e2d))
* **android:** reload subscriptions on feed refresh ([71c920f](https://github.com/mojoaar/kilder/commit/71c920fc9a2fe080b069a24db27869a13199fa90))

## [1.12.0](https://github.com/mojoaar/kilder/compare/v1.11.1...v1.12.0) (2026-12-28)


### Features

* **auth:** add admin-configurable Turnstile signup protection ([2563259](https://github.com/mojoaar/kilder/commit/25632598874ab500d9e18cb7985eabf3386ea25e))
* **auth:** add admin-configurable Turnstile signup protection ([886b1b1](https://github.com/mojoaar/kilder/commit/886b1b15e19d20710c0db0530aa3bee884c8b7e5))


### Bug Fixes

* **admin:** preserve Turnstile toggle when the field is omitted ([d997f84](https://github.com/mojoaar/kilder/commit/d997f84e559882afadd2295ffd4ad9b707b25653))
* **auth:** match Turnstile widget width to signup fields ([79aaa88](https://github.com/mojoaar/kilder/commit/79aaa8819dadbbd9cb7f05cecd81c68e492ca0eb))

## [1.11.1](https://github.com/mojoaar/kilder/compare/v1.11.0...v1.11.1) (2026-12-23)


### Bug Fixes

* **admin:** preserve seasonal setting checkbox ([e1db177](https://github.com/mojoaar/kilder/commit/e1db177ecacdf4ba179a1c2cbb21cf56493e8541))
* **auth:** reconstruct proxied requests for client IP wrapper ([620b90e](https://github.com/mojoaar/kilder/commit/620b90e16909886a1fd0fb2947e6dfa500af40de))
* **auth:** revoke reset sessions and protect final admin deletion ([1e40199](https://github.com/mojoaar/kilder/commit/1e401999fc6fd2dd33570ac3474d1f6f63606790))
* **browser:** preserve locale filters and hydration ([84beb96](https://github.com/mojoaar/kilder/commit/84beb968e59635972941c0cec5b88813ef981dd4))
* **browser:** recover avatar errors and harden offline fallback ([b86e45c](https://github.com/mojoaar/kilder/commit/b86e45cde985a597b1d2f11f0665bf4762d0bcc6))
* **db:** fail startup when migration lock is unavailable ([4b51cf2](https://github.com/mojoaar/kilder/commit/4b51cf229153a35cb621dd83841a79cf3eaf7c69))
* **db:** serialize migrations across processes ([745c929](https://github.com/mojoaar/kilder/commit/745c9291dfc29efadb57f11a0a43541e5a458a55))
* **email:** preserve file mail ordering within a millisecond ([df39bac](https://github.com/mojoaar/kilder/commit/df39bac5f94843ff068a672fe828e48a91b94fce))
* **enrichment:** preserve user state when merging duplicate items ([8c13e4d](https://github.com/mojoaar/kilder/commit/8c13e4da0c69f77173dc93ac99c259a446d3aed3))
* **enrichment:** schedule pending items by oldest attempt ([78040fa](https://github.com/mojoaar/kilder/commit/78040fac471731ead703512f2af188541acf2e10))
* **enrichment:** serialize overlapping redirect merge chains ([f0cfc7d](https://github.com/mojoaar/kilder/commit/f0cfc7dd55967f3711ab6ce3b42c0e8c3aeac00a))
* **feeds:** keep ETags stable for unchanged items ([76f0f0f](https://github.com/mojoaar/kilder/commit/76f0f0f0ad162c8fad1f0a9e4ad04235d7cf3ff5))
* **items:** apply saved and read patches atomically ([ff019c3](https://github.com/mojoaar/kilder/commit/ff019c3dbe2ec446a497047ad19ece10c4024ef6))
* **items:** make read state canonical across duplicate stories ([d0cceb9](https://github.com/mojoaar/kilder/commit/d0cceb947c4cc7754746bc40b9d2b851f6f1ad9c))
* **media:** cap thumbnail decoded pixel count ([5c4074f](https://github.com/mojoaar/kilder/commit/5c4074fbb025832e80c4b9635743d731c43d03c4))
* **news:** ignore stale server props after optimistic updates ([394191e](https://github.com/mojoaar/kilder/commit/394191ef70125c04b67a4abe6869bf0ffd815607))
* **news:** prevent stale optimistic item-state updates ([eb4ee55](https://github.com/mojoaar/kilder/commit/eb4ee55fba5f75727e54699bb48e681efa44cdca))
* **push:** bound and revalidate subscription delivery ([fd2ea6e](https://github.com/mojoaar/kilder/commit/fd2ea6ec17672b39bc218fa0fbc870dba3503fe8))
* **push:** reject oversized responses deterministically ([20ef48c](https://github.com/mojoaar/kilder/commit/20ef48c3c68ffde6a919f6f7f36dcbb68c01cb81))
* **pwa:** localize offline fallback for all locales ([d07bbf4](https://github.com/mojoaar/kilder/commit/d07bbf49bca9f3fde98ebb6211fe1bc382e9e5aa))
* remediate audit findings across security, state, operations and browser ([144b7f5](https://github.com/mojoaar/kilder/commit/144b7f553e3c7c87a4b36e619b15c9cca733825c))
* **scraping:** coordinate runs across web and worker processes ([9cb812f](https://github.com/mojoaar/kilder/commit/9cb812f7a74fc839952f6b939edde36040d23ded))
* **scraping:** record source failures once across the full pipeline ([3f7f527](https://github.com/mojoaar/kilder/commit/3f7f52784624023febf8eb201de54f907bea79bd))
* **scraping:** retry missing enclosure thumbnails on existing items ([9be07fb](https://github.com/mojoaar/kilder/commit/9be07fb5879b9bda680a2a2c07c3a6a21f489781))
* **scraping:** synchronize redirect merges with item state writes ([3d952d4](https://github.com/mojoaar/kilder/commit/3d952d4c28f1cb196deb4c7e9416d8a95c9af22e))
* **seasonal:** preserve preferences and time-based motion ([6944772](https://github.com/mojoaar/kilder/commit/6944772cd965a9a84f66f48b84d381d87f92d162))
* **security:** bound hostile feed and article DOM complexity ([71aab7b](https://github.com/mojoaar/kilder/commit/71aab7bf23376ec1546f8d72f58e226958b663b5))
* **security:** derive rate-limit identity from trusted proxies ([88702c7](https://github.com/mojoaar/kilder/commit/88702c745f426a58bebb45d9db5bad3633421c91))
* **security:** guard all remaining source adapters against hostile DOM complexity ([b312c4e](https://github.com/mojoaar/kilder/commit/b312c4eca07dbaca17d3b6f7da7789af53bcbbeb))
* **sources:** handle invalid upstream HTTP statuses safely ([9125c9d](https://github.com/mojoaar/kilder/commit/9125c9df91f9159d0cce3665387e80383132ac85))
* **theme:** preserve server appearance without browser override ([f2b0b49](https://github.com/mojoaar/kilder/commit/f2b0b492281745247d3ce894c6dead4a55d184fc))
* **uploads:** align server action and avatar limits ([0401d79](https://github.com/mojoaar/kilder/commit/0401d7988a38844b38b707858464bba400fc482a))
* **worker:** bundle runtime dependencies for container startup ([572d7a5](https://github.com/mojoaar/kilder/commit/572d7a527398d40474c975c4454a3555e2867962))
* **worker:** drain sampling and pruning before closing the database ([0a84214](https://github.com/mojoaar/kilder/commit/0a84214db2d7708291ec780e49204853ac7d8615))


### Performance Improvements

* **items:** remove duplicate ranking and add child indexes ([f6d92c4](https://github.com/mojoaar/kilder/commit/f6d92c430b70f980b8037ef123bb7e5ab11899a6))
* **opml:** batch matching subscription imports ([6d7c48d](https://github.com/mojoaar/kilder/commit/6d7c48d3a8f5c83629eb904c27ae8d9fb8ae83cd))
* **sources:** bound media cleanup during source deletion ([913f43e](https://github.com/mojoaar/kilder/commit/913f43ecff313c7387f8477baf32e856e74cba5d))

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
