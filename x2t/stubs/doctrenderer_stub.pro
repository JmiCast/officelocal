# Builds libdoctrenderer from doctrenderer_stub.cpp (see that file).
# Copied next to the real doctrenderer.pro by build.sh.
QT -= core gui

TARGET = doctrenderer
TEMPLATE = lib

CORE_ROOT_DIR = $$PWD/../..
PWD_ROOT_DIR = $$PWD
include($$CORE_ROOT_DIR/Common/base.pri)

DEFINES += DOCTRENDERER_USE_DYNAMIC_LIBRARY_BUILDING

HEADERS += $$PWD/doctrenderer.h $$PWD/docbuilder.h
SOURCES += $$PWD/doctrenderer_stub.cpp
