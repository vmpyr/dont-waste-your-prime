# Don't Waste Your Prime

Self-hosted calendar, task scheduler and routine tracker. Plan tasks, events and routines on one
calendar, get suggested time slots, record what actually happened and review it in a weekly report.

## Features

- Tasks, events and routines on a single calendar (day, week, month, agenda)
- Slot suggestions, week planning and learned breaks
- Planned vs. actual time tracking with completion notes
- Weekly reports
- Reminders via Web Push, ntfy and Gotify
- ICS feeds and import, JSON export and import
- REST API with personal access tokens
- Multi-user with invite-only registration
- Installable PWA with offline support
- SQLite by default, PostgreSQL optional

## Installation

Prime runs as a single Docker container. Save a `docker-compose.yml` file like this one:

```yaml
services:
  prime:
    image: ghcr.io/vmpyr/dont-waste-your-prime:latest
    ports:
      - '8080:8080'
    volumes:
      - prime-data:/data
    environment:
      # PRIME_PUBLIC_URL: 'https://prime.example.com'
      # PRIME_SECRET_KEY: '32-random-bytes-base64'
    restart: unless-stopped

volumes:
  prime-data:
```

Start it with Docker Compose, then open `http://localhost:8080` and create the admin account.
The setup code is printed in the logs (`docker compose logs prime`) unless
`PRIME_SETUP_TOKEN` is set.

To use PostgreSQL instead, point `PRIME_DATABASE_URL` at your database. The
`docker-compose.pg.yml` file in this repo shows a complete setup.

### Configuration

| Variable | Default | Description |
|---|---|---|
| `PRIME_PUBLIC_URL` | `http://localhost:8080` | Public URL used in links, feeds and notifications |
| `PRIME_DATABASE_URL` | SQLite in `/data` | `postgres://…` to use PostgreSQL |
| `PRIME_SECRET_KEY` | generated in `/data` | 32-byte base64 key for signing and encryption |
| `PRIME_SETUP_TOKEN` | generated | Code required for first-run setup |
| `PRIME_TRUST_PROXY` | `false` | Trust `X-Forwarded-*` headers from a reverse proxy |
| `PRIME_NOTIFY_ALLOW_PRIVATE` | `false` | Allow ntfy/Gotify servers on private networks |
| `PRIME_LOG_LEVEL` | `info` | Log level |

Serve it behind a TLS reverse proxy and set `PRIME_PUBLIC_URL` to the https URL.

### Administration

```sh
docker compose exec prime prime admin list
docker compose exec prime prime admin reset-password --email you@example.com
```

Back up the `/data` volume. It holds the SQLite database, the secret key and the push keys.

## Development

Requires Nix with flakes and direnv. The dev shell provides Node, pnpm, PostgreSQL and Playwright.

```sh
direnv allow
pnpm install
pnpm dev
```

| Task | Command |
|---|---|
| Lint and typecheck | `pnpm lint && pnpm typecheck` |
| Unit and integration tests | `pnpm test` |
| Tests on PostgreSQL | `pg-start && pnpm test:pg` |
| End-to-end tests | `pnpm build && pnpm e2e` |
| Full pipeline | `pnpm run ci` |

See [AGENTS.md](AGENTS.md) for architecture and contribution guidelines.

## License

[AGPL-3.0](LICENSE)
