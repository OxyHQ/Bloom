#!/usr/bin/env bash
# The VM bench's package, assembled at <dir>: `VMBench`, with crates/ir's VMBench fixture's Screen
# module (#1153's screen code) and tests/jvm/vm/micro's Micro module; with `--views`, also the
# Views module the bench APK recomposes (tests/android/vm-bench/Views). Its `.bloom/std` is the
# fixture's.
#   scripts/vm-bench-package.sh <dir> [--views]
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
OUT=$1
VIEWS=${2:-}
rm -rf "$OUT" && mkdir -p "$OUT/Sources"
cp -r "$C/crates/ir/tests/fixtures/VMBench/Sources/Screen" "$HERE/tests/jvm/vm/micro/Sources/Micro" "$OUT/Sources/"
TARGETS='    .module("Screen"),\n    .module("Micro"),\n'
if [ "$VIEWS" = --views ]; then
  cp -r "$HERE/tests/android/vm-bench/Views" "$OUT/Sources/"
  TARGETS="$TARGETS"'    .module("Views"),\n'
fi
[ -d "$C/crates/ir/tests/fixtures/VMBench/.bloom" ] && cp -r "$C/crates/ir/tests/fixtures/VMBench/.bloom" "$OUT/"
printf '%s\n' '// The Bloom VM'"'"'s bench (ADR 0004 D4): #1153'"'"'s screen code and the VM'"'"'s microbenchmarks.' \
  'let package = Package(' '  name: "VMBench",' '  platforms: [.iOS(17), .android(26), .web],' \
  '  dependencies: [' '    .package("Bloom", from: "23.9.1"),' '  ],' '  targets: [' > "$OUT/Package.bloom"
printf "$TARGETS" >> "$OUT/Package.bloom"
printf '%s\n' '  ]' ')' >> "$OUT/Package.bloom"
