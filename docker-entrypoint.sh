#!/bin/sh
set -eu

# Bind mounts and pre-existing volumes can arrive owned by another uid (host
# user, rootful Docker, or rootless namespace). Repair ownership as root, then
# drop to the unprivileged prime user. With `--user`, run as given.
if [ "$(id -u)" = "0" ]; then
  data_dir="${PRIME_DATA_DIR:-/data}"
  mkdir -p "$data_dir"
  chown -R prime:prime "$data_dir"
  exec setpriv --reuid=prime --regid=prime --init-groups -- "$@"
fi

exec "$@"
