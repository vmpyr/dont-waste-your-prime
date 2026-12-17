# AGENTS.md

Guide for humans and coding agents contributing to Prime. Read this before changing code.

## Layout

```
apps/server        @prime/server   Hono API, background jobs, CLI, serves the built SPA
apps/web           @prime/web      React SPA + service worker (PWA)
packages/contracts @prime/contracts zod schemas, DTOs, endpoint contracts, error codes (single source of truth)
packages/core      @prime/core     pure, isomorphic domain logic (time, recurrence, scheduling, reports, quick-add)
e2e                @prime/e2e      Playwright specs (desktop + mobile projects)
scripts/ci.sh      full local CI pipeline
```

Dependency direction is enforced by ESLint: `web → contracts, core`, `server → contracts, core`,
`core → contracts (types only)`, `contracts → zod`. Web and server never import each other.

## Environment

- Enter the dev shell with `direnv allow` (or `nix develop`). Never install Node, pnpm, Postgres or Playwright
  browsers globally; toolchain changes go through `flake.nix`.
- `@playwright/test` is pinned to exactly `$PRIME_PLAYWRIGHT_VERSION` from the flake.
- SQLite is the default everywhere. PostgreSQL is only for the dual-database test run: `pg-start` / `pg-stop`.
- Local overrides go in an untracked `.env.local`.

## Commands

| Task | Command |
|---|---|
| Dev servers | `pnpm dev` |
| Lint / types | `pnpm lint`, `pnpm typecheck` |
| Unit + integration (SQLite) | `pnpm test` |
| Integration on PostgreSQL | `pg-start && pnpm test:pg` |
| E2E | `pnpm build && pnpm e2e` |
| Everything | `pnpm run ci` (`SKIP_DOCKER=1` to skip the image build) |
| Sample data | `node apps/server/dist/cli.js dev seed --sample [--now <iso>]` |
| OpenAPI | `pnpm --filter @prime/contracts openapi` |

A change is done when lint, typecheck and tests pass on SQLite **and** PostgreSQL where the server is involved.

## Core rules

**Contracts first.** Every endpoint is declared once in `packages/contracts/src/endpoints/*.ts` with
`defineEndpoint`. The server registers it with `registerEndpoint` (validation, auth scope, idempotency,
SSE invalidation); the web calls it with `api(endpoint, input)` or a typed action. Change the contract first.

**Time.** Use the Temporal API via `@prime/core/time`; no `Date` math in domain code and never read the clock
inside core (`now` is always a parameter; the server uses `ctx.clock`). Instants are epoch milliseconds;
local dates/times are `YYYY-MM-DD` / `HH:MM` strings. Logical days follow the user's day boundaries.

**Data isolation.** Server code reads and writes user data only through `repos(ctx)`, which scopes every query
by user id. Raw Kysely builders outside `repos/`, `db/` and admin services are lint-banned. Every user table
has `user_id` with `ON DELETE CASCADE`. Booleans are `0/1` integers and JSON is text in both databases; no
database-specific SQL outside `db/dialect.ts`. Migrations are append-only and registered in `db/migrate.ts`.

**Services.** Multi-statement mutations run in `db.transaction()`. The task service is the only writer of
`tasks`; cross-cutting effects (reminders, report staleness) run through the hook registry in
`services/hooks/` after commit. Background jobs register with `jobs/registry.ts` and must be idempotent.

**Web state.** Server data lives only in TanStack Query. View/date/selected item live in the URL. UI-only state
lives in zustand stores in `src/state/`. Mutations go through typed actions (`defineAction` + `useAction`)
so they get optimistic updates, the offline outbox and undo.

**UI.** `src/styles/*.css` are copied verbatim from the design system; never edit them. Feature CSS goes in the
feature folder with a feature prefix. Components emit the design system's class names. No user-facing literal
strings in TSX: add keys to `src/i18n/en/<feature>.json`. Format dates/times only via `@prime/core/format`.
Every new screen needs light/dark, empty, loading and error states, keyboard access and aria labels.

**Dependencies.** Keep the dependency list small; discuss before adding a package. No date libraries besides
Temporal and chrono-node, no CSS frameworks, no chart libraries.

## Code style

- TypeScript strict, ESM only, explicit `.ts`/`.tsx` extensions on relative imports (Node runs the server
  source directly in dev). No enums, namespaces or parameter properties.
- Prettier: width 100, single quotes, trailing commas.
- Comments are short (one or two lines) and explain intent, never restate code. Don't reference planning
  documents, tickets or section numbers in code.
- Tests live next to the code (`*.test.ts`); server integration tests in `apps/server/test/` must pass on both
  databases.

## Commits

Single-line Conventional Commits: `type(scope): summary`, lowercase, imperative, no trailing period.
Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`. Scope is the folder or package
(`server`, `web`, `core`, `contracts`, `e2e`) or empty. Example: `feat(web): add PWA notifications`.
Keep commits focused on one area.
