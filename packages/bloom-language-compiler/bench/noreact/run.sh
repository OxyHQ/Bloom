#!/usr/bin/env bash
# ADR 0004's web gate for one screen: the React path and the DOM renderer built from the same
# `.bloom` source, sized, then measured in Chrome (interleaved runs, CPU ×4) with `--gate`.
#
#   bench/noreact/run.sh <built Bloom checkout> [View] [runs]
#
# The checkout gives the React path its built packages (`bun run build` at its root and in
# packages/bloom-language, the compiler's addon built) and its node_modules; this checkout's
# `bloom` binary (target/debug or target/release) builds the DOM path. Runs are chunked: this
# machine's CPU is unstable under long multi-core load, so a crashed run is rerun alone.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bloom_checkout="$(cd "$1" && pwd)"
view="${2:-Settings/NotificationSettings}"
runs="${3:-10}"
compiler="$here/../.."
bloom_bin="$compiler/target/release/bloom"
[ -x "$bloom_bin" ] || bloom_bin="$compiler/target/debug/bloom"
out="${BENCH_OUT:-$(mktemp -d)}"
mkdir -p "$out"
export NODE_PATH="$bloom_checkout/node_modules"

(cd "$here/app" && "$bloom_bin" build web --renderer dom --view "$view")
rm -rf "$out/dom" && cp -r "$here/app/.bloom/dist/web" "$out/dom"
node "$here/build-react.mjs" --bloom "$bloom_checkout" --package "$here/app" --view "$view" --out "$out/react" >/dev/null
echo "React path:" && node "$here/size.mjs" "$out/react" | head -1
echo "DOM renderer:" && node "$here/size.mjs" "$out/dom" | head -1
node "$here/measure.mjs" --react "$out/react" --dom "$out/dom" --runs "$runs" --json "$out/measure.json" --gate
