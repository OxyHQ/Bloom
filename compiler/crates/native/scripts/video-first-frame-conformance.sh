#!/usr/bin/env bash
# A video view's first frame on Kotlin (runtime/android/so/oxy/bloom/ui/VideoFirstFrame.kt, no Android): the poster until the media's
# first frame is on the view's surface, never again after it, whatever the pool does with the decoder (tests/jvm/VideoFirstFrameConformance.kt).
# Uses the Kotlin compiler from the Gradle cache (GRADLE_USER_HOME_DIR).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
C=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$C/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm):$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
# Compose's snapshot state as the JVM's stub (ComposeStubs.kt): a plain box.
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB" -d "$OUT" \
  "$ROOT"/runtime/android/so/oxy/bloom/ui/VideoFirstFrame.kt "$HERE"/tests/jvm/ComposeStubs.kt "$HERE"/tests/jvm/VideoFirstFrameConformance.kt 2>&1 | grep -v "^warning" || true
java -cp "$OUT:$STDLIB" VideoFirstFrameConformanceKt
