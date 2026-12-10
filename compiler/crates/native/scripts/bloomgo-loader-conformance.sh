#!/usr/bin/env bash
# BloomGO's loader on Kotlin (runtime/android/so/oxy/bloom/go, pure Kotlin, no Android and no
# Compose) against a local dev server in the shape `bloom run go` serves
# (tests/jvm/BloomGoLoaderConformance.kt): manifest checks, module hashes, ETags, the long poll and
# the session's token, with no network beyond the loopback.
# Uses the Kotlin compiler from the native backend's Gradle cache (GRADLE_USER_HOME_DIR).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
# The repository root: the platform runtimes are runtime/<platform>, beside compiler/.
ROOT=$(cd "$HERE/../../.." && pwd)
C=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$C/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm):$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
R="$ROOT/runtime/android/so/oxy/bloom/go"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB" -d "$OUT" \
  "$R/BloomGoJson.kt" "$R/BloomGoManifest.kt" "$R/BloomGoLoader.kt" "$HERE/tests/jvm/BloomGoLoaderConformance.kt" 2>&1 | grep -v "^warning" || true
java -cp "$OUT:$STDLIB" BloomGoLoaderConformanceKt
