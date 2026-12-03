# Toolbox for the fetch/update, build and deploy scripts. Runs natively on arm64 and amd64:
# the scripts pick the matching ONLYOFFICE package for the container arch.
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl jq xz-utils zstd unzip rsync brotli \
      lftp openssh-client nodejs \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /repo
