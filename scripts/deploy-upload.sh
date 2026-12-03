#!/usr/bin/env bash
# Runs inside the tools container (see scripts/deploy).

set -euo pipefail

set -a
. deploy/ionos.env
set +a
: "${SFTP_HOST:?}" "${SFTP_USER:?}" "${SFTP_PASSWORD:?}"
REMOTE_DIR=${REMOTE_DIR:-.}

# The server's host key is remembered in deploy/known_hosts on first use and
# checked from then on (it is public, so the file is committed).
SSH="ssh -a -x -o UserKnownHostsFile=/repo/deploy/known_hosts -o StrictHostKeyChecking=accept-new"

export LFTP_PASSWORD="$SFTP_PASSWORD"
# Vendor first: the shell must never point at a vendor version that is not there yet.
lftp --env-password -u "$SFTP_USER" "sftp://$SFTP_HOST" <<LFTP
set cmd:fail-exit yes
set net:max-retries 3
set net:timeout 30
set sftp:connect-program "$SSH"
mirror --reverse --parallel=4 --no-perms --verbose=1 dist/v $REMOTE_DIR/v
mirror --reverse --parallel=4 --no-perms --verbose=1 dist $REMOTE_DIR
LFTP
