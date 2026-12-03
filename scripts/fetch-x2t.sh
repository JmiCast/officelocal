#!/usr/bin/env bash
# Downloads CryptPad's WebAssembly build of x2t (the ONLYOFFICE converter) into
# vendor/x2t. Runs inside the `tools` container (see scripts/update).
#
# Temporary supplier: phase 3 replaces this with our own reproducible build.

source "$(dirname "$0")/lib.sh"
require_container
: "${X2T_WASM_VERSION:?missing in versions.env}"

zip="$CACHE/x2t-wasm_${X2T_WASM_VERSION}.zip"
dest="$VENDOR/x2t"
stamp="$dest/.version"

if [ "$(cat "$stamp" 2>/dev/null || true)" = "$X2T_WASM_VERSION" ] && [ "${FORCE:-0}" != 1 ]; then
  log "x2t $X2T_WASM_VERSION already in vendor/x2t"
  exit 0
fi

# The tag contains a '+', which must be percent-encoded in the URL.
base="https://github.com/cryptpad/onlyoffice-x2t-wasm/releases/download/v${X2T_WASM_VERSION//+/%2B}"
download "$base/x2t.zip" "$zip"

expected=$(curl -fsSL --max-time 30 "$base/x2t.zip.sha512" | cut -d' ' -f1)
actual=$(sha512sum "$zip" | cut -d' ' -f1)
[ "$expected" = "$actual" ] || die "checksum mismatch for $zip (delete the file and retry)"
log "checksum ok"

rm -rf "$dest"
mkdir -p "$dest"
unzip -q "$zip" -d "$dest"
[ -s "$dest/x2t.wasm" ] && [ -s "$dest/x2t.js" ] || die "unexpected x2t.zip layout"
echo "$X2T_WASM_VERSION" > "$stamp"

log "done: $(du -sh "$dest" | cut -f1) in vendor/x2t"
