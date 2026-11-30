#!/usr/bin/env bash
# The VM bench's screen code on Hermes (tests/jvm/vm/hermes-bench.ts): bloomc's TypeScript, bundled
# by esbuild, compiled by hermesc -O (what a release APK ships), run by the host's hermes.
#   scripts/vm-bench-hermes.sh   (after scripts/vm-bench.sh, whose package it reuses)
# HERMES_BIN: the directory of hermes and hermesc (default: Static Hermes's host build).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
T=${CARGO_TARGET_DIR:-$C/target}
BLOOMC=${BLOOMC:-$T/release/bloomc}
HB=${HERMES_BIN:-$HOME/.local/share/bloom-lang/shermes/build-host/bin}
# esbuild: this checkout's, else the main checkout's (worktrees have no node_modules of their own).
ESBUILD_DIR=${ESBUILD_DIR:-$(for d in "$C/../../node_modules/esbuild" "$(git -C "$C" rev-parse --path-format=absolute --git-common-dir)/../node_modules/esbuild"; do [ -d "$d" ] && { cd "$d" && pwd; break; }; done)}
WORK=${VM_WORK:-$HOME/.cache/bloom-vm-android/bench}
TS=$WORK/ts
rm -rf "$TS" && mkdir -p "$TS"
for pkg in pkg micro; do "$BLOOMC" build "$WORK/$pkg" --out "$TS" 2>&1 | tail -1; done
"$BLOOMC" build "$WORK/pkg/.bloom/std/Bloom" --out "$TS/.bloom/std/Bloom" 2>&1 | tail -1
(cd "$WORK/pkg/.bloom/std/Bloom" && find . -name '*.ts' ! -name '*.d.bloom.ts' -exec cp --parents {} "$TS/.bloom/std/Bloom/" \;)
# The standard library's UI half imports React and Expo; the bench's logic never runs it.
printf 'export const useSyncExternalStore = () => undefined;\nexport const TurboModuleRegistry = { get: () => null, getEnforcing: () => null };\nexport const NativeModules = {};\nexport const Platform = { OS: "android" };\nexport default {};\n' > "$TS/stub.js"
cp "$HERE/tests/jvm/vm/hermes-bench.ts" "$TS/"
node -e 'const fs=require("fs");fs.writeFileSync(process.argv[2],"var PAGE="+JSON.stringify(fs.readFileSync(process.argv[1],"utf8"))+";\n")' "$WORK/page200.json" "$TS/page.js"
# `.bloom` imports are their TypeScript.
ESM=$ESBUILD_DIR/lib/main.js
cat > "$TS/bloom-resolve.mjs" <<JS
import { build } from '$ESM';
import path from 'node:path';
await build({
  entryPoints: [process.argv[2]], bundle: true, format: 'iife', target: 'es2020', outfile: process.argv[3],
  logLevel: 'warning', banner: { js: 'var global = globalThis;' },
  plugins: [{ name: 'bloom', setup(b) {
    b.onResolve({ filter: /^(react|react-native|expo-[a-z-]+|@react-native[a-z/-]*)\$/ }, () => ({ path: path.resolve('stub.js') }));
    b.onResolve({ filter: /\\.bloom\$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\\.bloom\$/, '.ts')) }));
  } }],
});
JS
(cd "$TS" && node bloom-resolve.mjs hermes-bench.ts bench.js)
printf "if (typeof Intl === 'undefined') globalThis.Intl = {};\n" | cat - "$TS/page.js" "$TS/bench.js" > "$TS/all.js"
"$HB/hermesc" -O -emit-binary -out "$TS/bench.hbc" "$TS/all.js"
"$HB/hermes" "$TS/bench.hbc"
