#!/usr/bin/env bash
# Downloads the pinned official ONLYOFFICE Document Server package and extracts
# its static client into vendor/onlyoffice, untouched:
#
#   web-apps/ sdkjs/ sdkjs-plugins/ fonts/ dictionaries/ document-templates/
#
# They stay siblings because api.js derives every other path from its own URL.
# Runs inside the `tools` container (see scripts/update). FORCE=1 re-extracts.

source "$(dirname "$0")/lib.sh"
require_container
: "${ONLYOFFICE_VERSION:?missing in versions.env}"

arch=$(dpkg --print-architecture)   # arm64 | amd64: the generators below are native binaries
asset="onlyoffice-documentserver_${arch}.deb"
deb="$CACHE/onlyoffice-documentserver_${ONLYOFFICE_VERSION}_${arch}.deb"
dest="$VENDOR/onlyoffice"
stamp="$dest/.version"

if [ "$(cat "$stamp" 2>/dev/null || true)" = "$ONLYOFFICE_VERSION" ] && [ "${FORCE:-0}" != 1 ]; then
  log "ONLYOFFICE $ONLYOFFICE_VERSION already in vendor/onlyoffice"
  exit 0
fi

download "https://github.com/ONLYOFFICE/DocumentServer/releases/download/v${ONLYOFFICE_VERSION}/${asset}" "$deb"

# Integrity: compare with the digest GitHub publishes for the release asset.
# TODO: pin the digests in the repo once we ship, so a tampered release cannot
# slip in; today this only catches corrupted downloads.
expected=$(curl -fsSL --max-time 30 -H 'Accept: application/vnd.github+json' \
  "https://api.github.com/repos/ONLYOFFICE/DocumentServer/releases/tags/v${ONLYOFFICE_VERSION}" \
  | jq -r --arg n "$asset" '.assets[] | select(.name == $n) | .digest // empty' || true)
actual="sha256:$(sha256sum "$deb" | cut -d' ' -f1)"
if [ -z "$expected" ]; then
  log "warning: could not get the published digest, skipping verification ($actual)"
elif [ "$expected" != "$actual" ]; then
  die "checksum mismatch for $deb: expected $expected, got $actual (delete the file and retry)"
else
  log "checksum ok ($actual)"
fi

# Extract on the container filesystem: ~19k small files are slow on a macOS bind mount.
work=$(mktemp -d /tmp/onlyoffice.XXXXXX)
trap 'rm -rf "$work"' EXIT

log "extracting (without the ~500 MB of help pages)"
dpkg-deb --fsys-tarfile "$deb" \
  | tar -x -C "$work" --exclude='*/main/resources/help' ./var/www/onlyoffice/documentserver
ds="$work/var/www/onlyoffice/documentserver"

# The next two steps replicate what the package itself does after install
# (/usr/bin/documentserver-generate-allfonts.sh and documentserver-flush-cache.sh).
# They generate files; they do not edit any shipped file.

log "generating web fonts and AllFonts.js from core-fonts (free-licensed only)"
export LD_LIBRARY_PATH="$ds/server/FileConverter/bin"
mkdir -p "$ds/fonts"   # allfontsgen silently writes nothing if it does not exist
"$ds/server/tools/allfontsgen" \
  --input="$ds/core-fonts" \
  --allfonts-web="$ds/sdkjs/common/AllFonts.js" \
  --allfonts="$ds/server/FileConverter/bin/AllFonts.js" \
  --images="$ds/sdkjs/common/Images" \
  --selection="$ds/server/FileConverter/bin/font_selection.bin" \
  --output-web="$ds/fonts" \
  --use-system="false" \
  --use-system-user-fonts="false"
[ -s "$ds/sdkjs/common/AllFonts.js" ] || die "allfontsgen did not produce AllFonts.js"
[ -n "$(ls -A "$ds/fonts")" ] || die "allfontsgen did not produce any web font"

log "generating presentation theme thumbnails"
"$ds/server/tools/allthemesgen" \
  --converter-dir="$ds/server/FileConverter/bin" \
  --src="$ds/sdkjs/slide/themes" \
  --output="$ds/sdkjs/common/Images"

# api.js ships as a template whose only placeholder is a cache-busting path
# prefix ("/<version>-{{HASH_POSTFIX}}") that the official nginx strips again.
# Left unreplaced, api.js itself skips the prefix (see extendAppPath), which is
# exactly what a plain static host needs. So: a byte-for-byte copy.
api="$ds/web-apps/apps/api/documents/api.js"
cp "$api.tpl" "$api"
grep -q "lastIndexOf('{{') < 0" "$api" \
  || die "api.js.tpl no longer guards the version prefix on the placeholder: review how api.js must be generated"

log "copying to vendor/onlyoffice"
mkdir -p "$dest"
rm -f "$stamp"
for dir in web-apps sdkjs sdkjs-plugins fonts dictionaries document-templates license; do
  rsync -a --delete "$ds/$dir/" "$dest/$dir/"
done
cp "$ds/LICENSE.txt" "$ds/3rd-Party.txt" "$dest/"
echo "$ONLYOFFICE_VERSION" > "$stamp"

log "done: $(du -sh "$dest" | cut -f1) in vendor/onlyoffice"
