#!/usr/bin/env bash
# Shared helpers for the scripts that run inside the `tools` container.

set -euo pipefail

REPO=/repo
VENDOR="$REPO/vendor"
CACHE="$VENDOR/.cache"

log() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

require_container() {
  [ -f /.dockerenv ] || die "run this through docker compose (see scripts/update)"
}

# download <url> <dest>: resumable, skipped when the file is already complete.
download() {
  local url=$1 dest=$2
  mkdir -p "$(dirname "$dest")"
  if [ -f "$dest" ]; then
    log "cached: $(basename "$dest")"
    return
  fi
  log "downloading $url"
  curl -fL --retry 3 --connect-timeout 20 -C - -o "$dest.part" "$url"
  mv "$dest.part" "$dest"
}
