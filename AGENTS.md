<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project notes

- Stack: Next.js 16 App Router, TypeScript, Drizzle ORM + Postgres, next-intl (en at `/`, da at `/da`), Vitest, Playwright. UI strings live in `messages/en.json` and `messages/da.json`; `src/i18n/messages.test.ts` enforces key parity.
- Commands: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `APP_URL=http://127.0.0.1:3199 npm run test:e2e` (port 3100 is often busy). Android: `cd apps/android && ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug`. Run all relevant checks before claiming completion.
- Local Postgres: container `kilder-db-1` on `127.0.0.1:5433`, user/pass/db `kilder`; tests use `kilder_test` (`TEST_DATABASE_URL` overrides). E2E global setup resets `kilder_test` and seeds fixtures; use `data/media` or a demo instance, not test fixtures, for README screenshots.
- This repo lives on a macOS external volume that creates `._*` AppleDouble files; they break git, vitest, esbuild and Docker. Clean them before git/build/test commands: `find . -name '._*' -not -path './node_modules/*' -not -path './.next/*' -not -path './.git/*' -delete` and `find .git -name '._*' -delete`.
- Releases: Conventional Commits feed release-please, which opens a release PR and updates `CHANGELOG.md`. Never hand-edit `CHANGELOG.md` with a manual `## [Unreleased]` section (that only causes merge conflicts and duplicate entries). Instead, split work into small, specific, scoped Conventional Commits — one commit per feature or fix (`feat(feeds): ...`, `fix(security): ...`, `perf(sources): ...`) rather than one vague catch-all commit — so release-please generates a clear, itemized changelog and release PR automatically. Merging the release PR creates the `vX.Y.Z` tag and release, and the auto-dispatched Release workflow publishes multi-arch `ghcr.io/mojoaar/kilder` tags.
- Keep `AGENTS.md` out of release-fix commits if the auto-generated Next.js block is noisy (`git add -A ':!AGENTS.md'`), but project notes here are intentional.
