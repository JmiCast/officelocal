#!/usr/bin/env bash
# Compiles ONLYOFFICE's x2t to WebAssembly. Runs inside the toolchain container
# (see Dockerfile); started by scripts/build-x2t, which gives it:
#
#   /recipe   this folder, read-only
#   /work     a Docker volume: sources, objects and the result in /work/out
#
#   CORE_TAG  tag of github.com/ONLYOFFICE/core, the same build as sdkjs/web-apps
#   JOBS      parallel compiler jobs (default 8)
#   LIBS_ONLY=1  stop before linking x2t
#
# Every step leaves a stamp in /work/.done and is skipped the next time, so a
# failed build resumes where it stopped. To redo one: rm /work/.done/<step>.
#
# The steps and their order follow CryptPad's Dockerfile
# (github.com/cryptpad/onlyoffice-x2t-wasm, AGPL-3.0). What differs: one source
# tree instead of a Docker stage per library, upstream core plus a patch
# instead of a modified copy, and ICU with real data (icu/).

set -euo pipefail

: "${CORE_TAG:?tag of ONLYOFFICE/core to build, e.g. v10.0.0.176}"
JOBS=${JOBS:-8}

RECIPE=/recipe
WORK=/work
CORE=$WORK/core
LIBS=$CORE/build/lib/linux_64
OUT=$WORK/out

BOOST_VERSION=1.84.0
OPENSSL_TAG=OpenSSL_1_1_1f # as build_tools/scripts/core_common/modules/openssl.py

# shellcheck disable=SC1091
. /emsdk/emsdk_env.sh >/dev/null 2>&1

log() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }

# step <name> <function>: runs the function once.
step() {
  local name=$1
  if [ -e "$WORK/.done/$name" ]; then
    echo "-- $name: done before"
    return
  fi
  log "$name"
  local start=$SECONDS
  "$2"
  mkdir -p "$WORK/.done"
  echo "$((SECONDS - start))" > "$WORK/.done/$name"
  echo "-- $name: $((SECONDS - start)) s"
}

# ----------------------------------------------------------------- sources

fetch_core() {
  rm -rf "$CORE"
  git clone --quiet --depth=1 --branch "$CORE_TAG" https://github.com/ONLYOFFICE/core.git "$CORE"
  cd "$CORE"
  git apply --whitespace=nowarn "$RECIPE/patches/core-wasm.patch"
  cp "$RECIPE"/stubs/doctrenderer_stub.* DesktopEditor/doctrenderer/
  # A commit of our own, so that a step can restore a file it changed.
  git -c user.name=build -c user.email=build@localhost commit --quiet --all --message 'WebAssembly build changes'
}

fetch_build_tools() {
  rm -rf "$WORK/build_tools"
  git clone --quiet --depth=1 --branch "$CORE_TAG" https://github.com/ONLYOFFICE/build_tools.git "$WORK/build_tools"
  cd "$WORK/build_tools"
  python configure.py
}

# Third-party sources that core downloads with its own scripts.
fetch_third_party() {
  local dir
  for dir in apple md html libxml; do
    (cd "$CORE/Common/3dParty/$dir" && python fetch.py)
  done
  # isatty() on a file that is not there.
  sed -i -e 's/b->yy_is_interactive = file ? (isatty( fileno(file) ) > 0) : 0;/b->yy_is_interactive = 0;/' \
    "$CORE/Common/3dParty/html/katana-parser/src/katana.lex.c"

  cd "$CORE/Common/3dParty/harfbuzz"
  cp "$WORK/build_tools/scripts/base.py" "$WORK/build_tools/scripts/config.py" .
  python make.py

  (cd "$CORE/Common/3dParty/brotli" && python make.py)
  (cd "$WORK/build_tools/scripts/core_common/modules" && python -c 'import hyphen; hyphen.make()')
}

build_openssl() {
  local dir=$CORE/Common/3dParty/openssl
  rm -rf "$dir/openssl"
  git clone --quiet --depth=1 --branch "$OPENSSL_TAG" https://github.com/openssl/openssl.git "$dir/openssl"
  cd "$dir/openssl"
  ./config enable-md2 no-shared no-asm --prefix="$dir/build/linux_64" --openssldir="$dir/build/linux_64"
  emmake make -j "$JOBS" build_libs
  emmake make install_dev
}

# Emscripten's own boost port lacks symbols x2t needs.
build_boost() {
  rm -rf "$WORK/boost" "$WORK/boost-build"
  mkdir -p "$WORK/boost" "$WORK/boost-build"
  curl -fsSL "https://github.com/boostorg/boost/releases/download/boost-$BOOST_VERSION/boost-$BOOST_VERSION.tar.xz" \
    | tar -xJ -C "$WORK/boost" --strip-components=1
  cd "$WORK/boost-build"
  CXXFLAGS=-fms-extensions emcmake cmake "$WORK/boost" \
    -DCMAKE_INSTALL_PREFIX="$WORK/boost-install" \
    '-DBOOST_EXCLUDE_LIBRARIES=context;cobalt;coroutine;fiber;log;thread;wave;type_erasure;serialization;locale;contract;graph'
  emmake make -j "$JOBS"
  emmake make install
  # Header-only pieces of the excluded serialization library that Apple/ needs.
  mkdir -p "$WORK/boost-install/include/boost/archive" "$WORK/boost-install/include/boost/serialization"
  cp -r "$WORK/boost/libs/serialization/include/boost/archive/iterators" "$WORK/boost-install/include/boost/archive/"
  cp "$WORK/boost/libs/serialization/include/boost/serialization/throw_exception.hpp" "$WORK/boost-install/include/boost/serialization/"
}

# ------------------------------------------------------------------- ICU
#
# Emscripten's ICU port (-sUSE_ICU) links a stub instead of the data, so no
# converter other than UTF-8/16/32 and Latin-1 exists. Here the data file is
# built with ICU's own tools, natively, with only what x2t uses (icu/filter.json),
# and it is embedded in the wasm (see link_x2t).

build_icu_data() {
  local version tag
  version=$(sed -n "s/^VERSION = '\(.*\)'/\1/p" /emsdk/upstream/emscripten/tools/ports/icu.py)
  tag=$(sed -n "s/^TAG = '\(.*\)'/\1/p" /emsdk/upstream/emscripten/tools/ports/icu.py)
  rm -rf "$WORK/icu" && mkdir -p "$WORK/icu" && cd "$WORK/icu"
  curl -fsSLO "https://github.com/unicode-org/icu/releases/download/$tag/icu4c-$version-src.tgz"
  curl -fsSLO "https://github.com/unicode-org/icu/releases/download/$tag/icu4c-$version-data.zip"
  tar -xzf "icu4c-$version-src.tgz"
  # The source package carries the data already built; the filter needs its sources.
  rm -rf icu/source/data
  unzip -q "icu4c-$version-data.zip" -d icu/source
  mkdir build && cd build
  # Native compiler on purpose (not emcc): only the data file is taken from here.
  env -u CC -u CXX ICU_DATA_FILTER_FILE="$RECIPE/icu/filter.json" \
    ../icu/source/runConfigureICU Linux --with-data-packaging=archive --disable-tests --disable-samples
  make -j "$JOBS"
  mkdir -p "$WORK/icu-data"
  cp data/out/icudt*l.dat "$WORK/icu-data/"
  ls -l "$WORK/icu-data"
}

# ---------------------------------------------------------------- libraries

# embuild <name> <project, relative to core> [qmake arguments...]
# qmake + make with Emscripten, objects in /work/obj/<name>. Flags as CryptPad's embuild.sh.
embuild() {
  local name=$1 project=$2
  shift 2
  local cflags="-sUSE_ICU=1 -sUSE_BOOST_HEADERS=0 -Os ${EXTRA_CFLAGS:-}"
  # Headers that core relies on getting through others, which libc++ does not do.
  local cxx_includes="-include cfloat -include climits -include cstdint"
  local lflags="-sUSE_ICU=1 -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=1mb -sASSERTIONS=0 -sERROR_ON_UNDEFINED_SYMBOLS=0 -sEMULATE_FUNCTION_POINTER_CASTS=1 ${EXTRA_LFLAGS:-}"
  mkdir -p "$WORK/obj/$name"
  cd "$WORK/obj/$name"
  qmake \
    "QMAKE_CXXFLAGS_RELEASE -= -O2" \
    "QMAKE_CXXFLAGS_RELEASE *= -Os" \
    "QMAKE_CC=emcc" \
    "QMAKE_CFLAGS+=$cflags" \
    "QMAKE_CXX=em++" \
    "QMAKE_CXXFLAGS+=$cflags $cxx_includes" \
    "QMAKE_LINK=em++" \
    "QMAKE_LFLAGS+=$cflags $lflags" \
    "DEFINES+=__linux__ HAVE_UNISTD_H _RWSTD_NO_SETRLIMIT" \
    "CONFIG+=staticlib core_wasm clang_no_exclude_libs" \
    "INCLUDEPATH+=$WORK/boost-install/include" \
    "$@" \
    "$CORE/$project"
  emmake make -j "$JOBS"
}

# lib <name> <project> [qmake arguments...]: one step per library.
lib() {
  local name=$1
  if [ -e "$WORK/.done/lib-$name" ]; then
    echo "-- lib-$name: done before"
    return
  fi
  log "lib-$name"
  local start=$SECONDS
  # make does not see a change in the list of objects or in the flags: always
  # a new archive, from new objects (qmake puts them next to the project).
  local project=$CORE/$2
  [ -d "$project" ] || project=$(dirname "$project")
  rm -rf "$LIBS/lib$name.a" "$project/core_build"
  embuild "$@"
  [ -s "$LIBS/lib$name.a" ] || { echo "lib$name.a was not built" >&2; exit 1; }
  mkdir -p "$WORK/.done"
  echo "$((SECONDS - start))" > "$WORK/.done/lib-$name"
  echo "-- lib-$name: $((SECONDS - start)) s"
}

build_libraries() {
  lib UnicodeConverter UnicodeConverter
  lib kernel Common
  lib kernel_network Common/Network

  # graphics and HtmlFile2 both list the CSS calculator: it is compiled in
  # HtmlFile2 only. FreeType is compiled in graphics only, though PdfFile and
  # HtmlFile2 list it too. Otherwise x2t gets duplicate symbols.
  # HtmlFile2 builds the calculator with CSS_CALCULATOR_WITH_XHTML, which adds
  # a member to NSCSS::CNode: graphics (SVG) must see the same class, or any
  # document with an SVG image corrupts memory.
  local css=Common/3dParty/html/css/CssCalculator.pri freetype=DesktopEditor/graphics/pro/freetype.pri
  git -C "$CORE" checkout --quiet -- $css $freetype
  sed -i -e 's,$$PWD/src/[^ ]*\.cpp,,' "$CORE/$css"
  EXTRA_CFLAGS=-Wno-register lib graphics DesktopEditor/graphics/pro "DEFINES+=CSS_CALCULATOR_WITH_XHTML"
  git -C "$CORE" checkout --quiet -- $css
  sed -i -e 's,$$FREETYPE_PATH/[^ ]*\.c,,' "$CORE/$freetype"

  lib CryptoPPLib Common/3dParty/cryptopp/project
  lib CompoundFileLib Common/cfcpp
  lib ooxmlsignature DesktopEditor/xmlsec/src/ooxmlsignature.pro
  lib doctrenderer DesktopEditor/doctrenderer/doctrenderer_stub.pro

  lib TxtXmlFormatLib TxtFile/Projects/Linux
  lib BinDocument OOXML/Projects/Linux/BinDocument
  lib DocxFormatLib OOXML/Projects/Linux/DocxFormatLib
  lib PPTXFormatLib OOXML/Projects/Linux/PPTXFormatLib
  lib XlsbFormatLib OOXML/Projects/Linux/XlsbFormatLib
  lib VbaFormatLib MsBinaryFile/Projects/VbaFormatLib/Linux
  lib DocFormatLib MsBinaryFile/Projects/DocFormatLib/Linux
  lib PptFormatLib MsBinaryFile/Projects/PPTFormatLib/Linux
  lib XlsFormatLib MsBinaryFile/Projects/XlsFormatLib/Linux
  lib OdfFormatLib OdfFile/Projects/Linux
  lib StarMathConverter OdfFile/Reader/Converter/StarMath2OOXML/StarMath2OOXML.pro
  lib RtfFormatLib RtfFile/Projects/Linux

  lib PdfFile PdfFile
  lib HtmlFile2 HtmlFile2
  lib EpubFile EpubFile
  lib XpsFile XpsFile
  lib OFDFile OFDFile
  lib DjVuFile DjVuFile
  lib IWorkFile Apple
  lib HWPFile HwpFile
  lib DocxRenderer DocxRenderer
}

# -------------------------------------------------------------------- x2t

# Features of the wasm that Emscripten 4.0.11 produces, as it names them to wasm-opt.
WASM_FEATURES="--mvp-features --enable-bulk-memory --enable-bulk-memory-opt --enable-call-indirect-overlong \
  --enable-multivalue --enable-mutable-globals --enable-nontrapping-float-to-int --enable-reference-types --enable-sign-ext"

link_x2t() {
  rm -rf "$WORK/obj/x2t" "$CORE"/build/bin
  # Linked at -O1: at -Os Emscripten runs Binaryen's whole -Os pipeline, whose
  # inlining pass was still running after 70 minutes on a module this size.
  EXTRA_LFLAGS="-O1 -L$WORK/boost-install/lib --pre-js $RECIPE/pre-js.js \
    --embed-file $WORK/icu-data@/icu \
    -sEXPORTED_RUNTIME_METHODS=ccall,FS,ENV -sEXPORTED_FUNCTIONS=_main1" \
    embuild x2t X2tConverter/build/Qt/X2tConverter.pro

  rm -rf "$OUT" && mkdir -p "$OUT"
  cd "$CORE/build/bin/linux_64"
  cp x2t "$OUT/x2t.js"
  # The same pipeline here, without inlining: half a minute.
  # shellcheck disable=SC2086
  "$EMSDK/upstream/bin/wasm-opt" "--no-inline=*" -Os --low-memory-unused --zero-filled-memory --no-stack-ir \
    $WASM_FEATURES x2t.wasm -o "$OUT/x2t.wasm"
  cd "$OUT"
  brotli --best --keep x2t.wasm
  ls -l "$OUT"
}

step core fetch_core
step build_tools fetch_build_tools
step third-party fetch_third_party
step openssl build_openssl
step boost build_boost
step icu-data build_icu_data
build_libraries
[ "${LIBS_ONLY:-0}" = 1 ] || step x2t link_x2t
