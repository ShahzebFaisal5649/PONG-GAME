#!/bin/sh
# Rebuilds web/public/js/core/pong.js (WebAssembly embedded) from the C++ in ../../src.
# Run from the repository root:
#   docker run --rm -v "$PWD:/src" emscripten/emsdk:4.0.10 sh web/wasm/build.sh
set -e
em++ -std=c++17 -O3 -Wall -Wextra --bind web/wasm/bindings.cpp -o web/public/js/core/pong.js \
  -sMODULARIZE -sEXPORT_ES6 -sEXPORT_NAME=createPong -sSINGLE_FILE -sENVIRONMENT=web,node \
  -sALLOW_MEMORY_GROWTH -sFILESYSTEM=0 -sDYNAMIC_EXECUTION=0
