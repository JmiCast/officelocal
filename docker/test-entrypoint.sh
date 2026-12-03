#!/usr/bin/env bash
# Install test dependencies into the node_modules volume when package-lock
# changes, then run the given command.
set -euo pipefail

stamp=node_modules/.lock-hash
current=$(sha256sum package-lock.json 2>/dev/null | cut -d' ' -f1 || echo none)

if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$current" ]; then
  if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
  sha256sum package-lock.json | cut -d' ' -f1 > "$stamp"
fi

exec "$@"
