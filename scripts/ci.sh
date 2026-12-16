#!/usr/bin/env bash
# Local CI pipeline (entry: `pnpm run ci` — `pnpm ci` is a pnpm builtin).
# Plain bash so a hosted workflow can call it unchanged.
set -euo pipefail

STARTED_PG=0
cleanup() {
  if [ "$STARTED_PG" = "1" ]; then
    docker compose -f docker-compose.test.yml down >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "==> install"
pnpm install --frozen-lockfile

echo "==> lint"
pnpm lint

echo "==> typecheck"
pnpm typecheck

echo "==> unit tests"
pnpm test

echo "==> integration (sqlite)"
pnpm --filter @prime/server test

echo "==> integration (postgres)"
if pg_isready -q -h 127.0.0.1 -p 54329; then
  export PRIME_TEST_PG_URL="${PRIME_TEST_PG_URL:-postgres://postgres@127.0.0.1:54329/prime_test}"
elif [ -n "${PRIME_TEST_PG_URL:-}" ] && psql "$PRIME_TEST_PG_URL" -c 'select 1' >/dev/null 2>&1; then
  : # PRIME_TEST_PG_URL already reachable
else
  echo "--> starting postgres via docker compose"
  docker compose -f docker-compose.test.yml up -d --wait
  STARTED_PG=1
  export PRIME_TEST_PG_URL="postgres://postgres@127.0.0.1:54329/prime_test"
fi
pnpm --filter @prime/server test:pg

echo "==> build"
pnpm build

echo "==> e2e"
pnpm e2e

if [ "${SKIP_DOCKER:-0}" != "1" ]; then
  echo "==> docker build"
  docker build -t prime:ci .
else
  echo "==> docker build skipped (SKIP_DOCKER=1)"
fi

echo "CI OK"
