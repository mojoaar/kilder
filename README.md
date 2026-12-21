# Kilder

Kilder (Danish for "sources") is a self-hosted news aggregator. It scrapes the
sources you configure on a schedule, stores the items, and lets each user
subscribe to the sources they care about. Everything you see in the web app is
also available as RSS/Atom feeds, a REST API and an MCP server, scoped to your
own subscriptions.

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

Migrations and the scraper scheduler run automatically when the app starts.

## Local development

Requires Node 26 and a Postgres 19 database.

```bash
npm install
docker compose up -d db
# create .env with DATABASE_URL=postgres://kilder:kilder@127.0.0.1:5433/kilder
npm run dev
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Start the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and integration tests (needs Postgres) |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run db:generate` | Generate a Drizzle migration from the schema |
| `npm run db:migrate` | Run migrations manually |

## Documentation

In-app documentation lives at `/docs` (Danish at `/da/docs`): API reference,
MCP setup, feeds and self-hosting.

## Support

If Kilder is useful to you, you can [buy me a coffee](https://www.buymeacoffee.com/mojoaar).

## License

Kilder is released under the [MIT License](LICENSE).

The theme tokens in `src/app/themes/` come from
[rimfrost](https://github.com/mojoaar/rimfrost) (MIT).
