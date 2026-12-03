#!/usr/bin/env bash
# Assembles dist/: the static site, ready to upload. Runs in the tools container.
#
#   dist/                 our code (src/) and deploy/htaccess
#   dist/brand/           brand/ (its robots.txt and sitemap.xml go to dist/)
#   dist/vendor-info.js   id and URL of the vendor tree
#   dist/v/<id>/          ONLYOFFICE and x2t, trimmed (deploy/dist-filter.txt)

source "$(dirname "$0")/lib.sh"
require_container

DIST="$REPO/dist"
info="$VENDOR/vendor-info.js"
[ -f "$info" ] || die "vendor/ is not ready: run scripts/update first"
id=$(sed -n 's/.*id: "\([^"]*\)".*/\1/p' "$info")
[ -n "$id" ] || die "could not read the vendor id from $info"

log "our code"
mkdir -p "$DIST/v/$id"
rsync -a --delete --exclude '/v/' --exclude '/brand/' --exclude '/vendor-info.js' --exclude '/.htaccess' "$REPO/src/" "$DIST/"
rsync -a --delete --exclude '/robots.txt' --exclude '/sitemap.xml' "$REPO/brand/" "$DIST/brand/"
# Files search engines look for at the root; they name the domain, so they are
# part of the brand (a copy of the code without brand/ publishes none).
for file in robots.txt sitemap.xml; do
  [ ! -f "$REPO/brand/$file" ] || cp "$REPO/brand/$file" "$DIST/$file"
done
cp "$info" "$DIST/vendor-info.js"
cp "$REPO/deploy/htaccess" "$DIST/.htaccess"

log "vendor $id"
# Only one vendor version is published at a time.
find "$DIST/v" -mindepth 1 -maxdepth 1 -type d ! -name "$id" -exec rm -rf {} +
rsync -a --delete --delete-excluded --filter="merge $REPO/deploy/dist-filter.txt" \
  "$VENDOR/" "$DIST/v/$id/"
cp "$REPO/deploy/htaccess-vendor" "$DIST/v/.htaccess"

# deploy/htaccess-vendor serves x2t.wasm.br to browsers that take brotli.
# CryptPad's package brings one; a build of our own may not.
wasm="$DIST/v/$id/x2t/x2t.wasm"
if [ ! -f "$wasm.br" ]; then
  log "compressing x2t.wasm"
  brotli --best --keep "$wasm"
fi

# The editor tries to register a service worker of its own at this path; it
# must stay missing or it would take the editor away from ours (deploy/README.md).
[ ! -e "$DIST/v/$id/onlyoffice/document_editor_service_worker.js" ] || die "document_editor_service_worker.js must not be served"

log "done: $(du -sh "$DIST" | cut -f1), $(find "$DIST" -type f | wc -l) files in dist/"
