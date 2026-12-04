# Toolchain to compile ONLYOFFICE's x2t converter to WebAssembly.
# Only the tools live here; sources and build tree go in a Docker volume
# (scripts/build-x2t). Based on the recipe published by CryptPad
# (github.com/cryptpad/onlyoffice-x2t-wasm, AGPL-3.0).
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      autoconf automake brotli build-essential ca-certificates cmake curl git \
      lbzip2 libtool make patch pkg-config python-is-python3 python3 \
      qt6-base-dev qtchooser xz-utils zip unzip \
 && rm -rf /var/lib/apt/lists/*

# git over HTTP/2 fails from inside Docker Desktop's network ("could not read
# Username", although the repository is public); HTTP/1.1 works.
RUN git config --system http.version HTTP/1.1

# Emscripten, pinned. Changing it means rebuilding everything.
ARG EMSCRIPTEN_VERSION=4.0.11
RUN git clone --depth=1 --branch ${EMSCRIPTEN_VERSION} https://github.com/emscripten-core/emsdk.git /emsdk \
 && /emsdk/emsdk install ${EMSCRIPTEN_VERSION} \
 && /emsdk/emsdk activate ${EMSCRIPTEN_VERSION}

RUN qtchooser -install qt6 "$(command -v qmake6)"
ENV QT_SELECT=qt6

WORKDIR /work
