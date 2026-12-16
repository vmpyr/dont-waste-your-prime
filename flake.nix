# Don't Waste Your Prime — development environment (nix develop / direnv `use flake`).
#
# App database default is SQLite (.data/prime.db). Postgres here exists ONLY for the
# dual-DB integration test run (`pg-start` / `pg-stop`, 127.0.0.1:54329, db `prime_test`).
# Toolchain: Node 26 LTS, pnpm 12, PostgreSQL 19 — bump via `nix flake update`.
{
  description = "Don't Waste Your Prime — dev shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});

      pgPort = "54329";
    in
    {
      devShells = forAllSystems (
        pkgs:
        let
          inherit (pkgs) lib;
          isLinux = pkgs.stdenv.hostPlatform.isLinux;
          postgres = pkgs.postgresql_19; # current major (2026-11)

          requireDevDir = name: ''
            if [ -z "''${PRIME_DEV_DIR:-}" ]; then
              echo "${name}: PRIME_DEV_DIR is not set — enter the dev shell first (direnv / nix develop)" >&2
              exit 1
            fi
            PGDATA="$PRIME_DEV_DIR/pg"
          '';

          pgStart = pkgs.writeShellApplication {
            name = "pg-start";
            runtimeInputs = [ postgres ];
            text = ''
              ${requireDevDir "pg-start"}
              PGRUN="$PRIME_DEV_DIR/pg-run"
              mkdir -p "$PGRUN"
              if [ ! -f "$PGDATA/PG_VERSION" ]; then
                initdb -D "$PGDATA" -U postgres --auth=trust --encoding=UTF8 --no-locale >/dev/null
              fi
              if ! pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
                pg_ctl -D "$PGDATA" -l "$PRIME_DEV_DIR/pg.log" -w \
                  -o "-c listen_addresses=127.0.0.1 -p ${pgPort} -k $PGRUN" start >/dev/null
              fi
              if ! psql -h 127.0.0.1 -p ${pgPort} -U postgres -tAc \
                  "SELECT 1 FROM pg_database WHERE datname = 'prime_test'" | grep -q 1; then
                createdb -h 127.0.0.1 -p ${pgPort} -U postgres prime_test
              fi
              echo "postgres ready: $PRIME_TEST_PG_URL"
            '';
          };

          pgStop = pkgs.writeShellApplication {
            name = "pg-stop";
            runtimeInputs = [ postgres ];
            text = ''
              ${requireDevDir "pg-stop"}
              if [ -f "$PGDATA/PG_VERSION" ] && pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
                pg_ctl -D "$PGDATA" -m fast -w stop >/dev/null
                echo "postgres stopped"
              else
                echo "postgres not running"
              fi
            '';
          };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs_26 # Active LTS "Lithium" (2026-10-28 → EOL 2029-04-30)
              pkgs.pnpm_12 # package.json "packageManager" must equal this exact version
              # native addons (better-sqlite3 fallback build via node-gyp); mkShell provides the C/C++ compiler
              pkgs.python3
              pkgs.gnumake
              pkgs.pkg-config
              pkgs.sqlite # sqlite3 CLI for inspecting .data/prime.db
              postgres # integration tests only
              pgStart
              pgStop
              pkgs.jq
              pkgs.git
              pkgs.nixfmt
            ]
            ++ lib.optionals isLinux [ pkgs.playwright-driver.browsers ];

            env = {
              PRIME_PORT = "8080";
              PRIME_PUBLIC_URL = "http://localhost:8080";
              PRIME_LOG_LEVEL = "debug";
              PRIME_TEST_PG_URL = "postgres://postgres@127.0.0.1:${pgPort}/prime_test";
              # PRIME_DATABASE_URL intentionally unset → SQLite default.
            }
            // lib.optionalAttrs isLinux {
              PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
              PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
              PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
              PRIME_PLAYWRIGHT_VERSION = pkgs.playwright-driver.version;
            };

            shellHook = ''
              export PRIME_DEV_DIR="$PWD/.data"
              export PRIME_DATA_DIR="$PRIME_DEV_DIR"
              mkdir -p "$PRIME_DEV_DIR"

              echo "prime dev shell · node $(node --version) · pnpm $(pnpm --version) · postgres ${postgres.version} (tests) · db: sqlite ($PRIME_DATA_DIR/prime.db)"
              ${lib.optionalString isLinux ''
                echo "  playwright ${pkgs.playwright-driver.version} — pin @playwright/test to exactly this version"
              ''}
              echo "  pg-start / pg-stop — local Postgres for integration tests only (PRIME_TEST_PG_URL)"
            '';
          };
        }
      );

      formatter = forAllSystems (pkgs: pkgs.nixfmt);
    };
}
