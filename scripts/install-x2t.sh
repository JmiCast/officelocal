#!/usr/bin/env bash
# Copies our own build of x2t (x2t/dist, made by scripts/build-x2t) into
# vendor/x2t. Runs inside the `tools` container (see scripts/update).
#
#   install-x2t.sh <version>    version as printed by scripts/x2t-version

source "$(dirname "$0")/lib.sh"
require_container
version=${1:?usage: install-x2t.sh <version>}

src="$REPO/x2t/dist"
dest="$VENDOR/x2t"
stamp="$dest/.version"

[ "$(cat "$src/VERSION" 2>/dev/null || true)" = "$version" ] \
  || die "x2t/dist holds x2t '$(cat "$src/VERSION" 2>/dev/null || true)', not $version: run scripts/build-x2t"

if [ "$(cat "$stamp" 2>/dev/null || true)" = "$version" ] && [ "${FORCE:-0}" != 1 ]; then
  log "x2t $version already in vendor/x2t"
  exit 0
fi

rm -rf "$dest"
mkdir -p "$dest"
cp "$src/x2t.js" "$src/x2t.wasm.br" "$dest/"
# Only the compressed wasm is committed.
brotli --decompress --keep "$dest/x2t.wasm.br"
brotli --keep "$dest/x2t.js"
[ -s "$dest/x2t.wasm" ] || die "could not unpack x2t.wasm.br"
echo "$version" > "$stamp"

log "done: $(du -sh "$dest" | cut -f1) in vendor/x2t"
