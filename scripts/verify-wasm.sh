#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WASM="$ROOT_DIR/public/wasm/libebur128.wasm"
GLUE="$ROOT_DIR/public/wasm/libebur128.js"

if [[ ! -f "$WASM" || ! -f "$GLUE" ]]; then
  echo "libebur128 WASM artifacts are missing. Run: pnpm build:wasm" >&2
  exit 1
fi

node --input-type=module <<'NODE'
import fs from "node:fs";
const wasmPath = new URL("./public/wasm/libebur128.wasm", `file://${process.cwd()}/`);
const bytes = fs.readFileSync(wasmPath);
await WebAssembly.compile(bytes);
console.log(`Verified ${bytes.byteLength} byte libebur128.wasm`);
NODE
