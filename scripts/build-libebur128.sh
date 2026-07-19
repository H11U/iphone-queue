#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENDOR_DIR="$ROOT_DIR/vendor/libebur128"
OUTPUT_DIR="$ROOT_DIR/public/wasm"
WRAPPER="$ROOT_DIR/src/analysis/wasm/libebur128-wrapper.c"

if ! command -v emcc >/dev/null 2>&1; then
  echo "Emscripten emcc is required to rebuild libebur128 WASM." >&2
  echo "Install and activate Emscripten, then rerun: pnpm build:wasm" >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"

emcc \
  "$VENDOR_DIR/ebur128/ebur128.c" \
  "$WRAPPER" \
  -I "$VENDOR_DIR/ebur128" \
  -O3 \
  -s MODULARIZE=1 \
  -s EXPORT_ES6=1 \
  -s ENVIRONMENT=web,worker \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s EXPORTED_FUNCTIONS='["_malloc","_free","_lq_init","_lq_add_frames","_lq_loudness_global","_lq_destroy"]' \
  -o "$OUTPUT_DIR/libebur128.js"

echo "Built $OUTPUT_DIR/libebur128.js and $OUTPUT_DIR/libebur128.wasm"
