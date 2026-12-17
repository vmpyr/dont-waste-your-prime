# Don't Waste Your Prime

A self-hostable calendar, task scheduler and routine tracker. Plan your week on a calendar, let it suggest
free slots, log what actually happened (with a short reflection), and generate an honest weekly report.

- Calendar with tasks, events (incl. floating birthdays) and routines on one timeline
- Smart slot suggestions, drag hints and "plan my week" that learn your breaks
- Completion popover with planned-vs-actual tracking and reflections
- Weekly reports, reminders (Web Push, ntfy, Gotify), ICS feeds/import, REST API with personal access tokens
- Multi-user, invite-only by default, installable PWA with offline support
- One Docker container, SQLite by default, PostgreSQL optional

## Install

```sh
docker compose up -d                       # SQLite, data in the `prime-data` volume, http://localhost:8080
docker compose -f docker-compose.pg.yml up -d   # PostgreSQL variant
```

Open the app and complete the first-run setup to create the admin account. If `PRIME_SETUP_TOKEN` is not set, a one-time setup code is generated on first boot and printed in the server logs; enter it on the setup screen. Useful settings:

| Variable | Default | Purpose |
|---|---|---|
| `PRIME_PUBLIC_URL` | `http://localhost:8080` | Absolute URL used for invite/reset links, ICS feeds and notifications |
| `PRIME_DATABASE_URL` | SQLite in `/data` | Set to `postgres://…` to use PostgreSQL |
| `PRIME_TRUST_PROXY` | `false` | Honour `X-Forwarded-*` behind a reverse proxy |
| `PRIME_NOTIFY_ALLOW_PRIVATE` | `false` | Allow ntfy/Gotify servers on private networks |

Admin recovery (no email in v1): `docker compose exec prime prime admin reset-password --email you@example.com`.
Back up the `/data` volume (SQLite database, secret key, VAPID keys).

## Development

The toolchain (Node 26, pnpm 12, PostgreSQL for tests, Playwright browsers) comes from the Nix flake.

```sh
direnv allow            # or: nix develop
pnpm install
pnpm dev                # server on $PRIME_PORT (8080) + Vite on 5173
```

- Sample data: `pnpm --filter @prime/server build && node apps/server/dist/cli.js dev seed --sample`,
  then log in as `maya@example.com` / `prime-sample-pass`.
- UI without a server: `VITE_FIXTURES=1 pnpm --filter @prime/web dev`.
- Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pg-start && pnpm test:pg`, `pnpm build && pnpm e2e`.
- Full local CI: `pnpm run ci` (`SKIP_DOCKER=1` skips the image build).

See [AGENTS.md](AGENTS.md) for architecture, conventions and contribution rules.

## License

[AGPL-3.0-only](LICENSE). The app links to its source code from the UI, as required by the license.
