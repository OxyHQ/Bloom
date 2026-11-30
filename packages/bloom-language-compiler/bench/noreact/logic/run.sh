#!/usr/bin/env bash
# ADR 0004's logic prototype: crates/native/tests/jvm/linked-client compiled by the TypeScript
# backend (bloomc, through a Bloom checkout's compiler addon) and by the Kotlin backend
# (bloom-native), each run against the mock server; both must print the same conformance lines.
#
#   BLOOM=<Bloom checkout with the addon built> BLOOM_NATIVE=<bloom-native> ICU4J=<icu4j.jar> run.sh
# ICU4J stands in for android.icu on the JVM (the Time and Localization externs format with it).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NATIVE=$(cd "$HERE/../../../crates/native" && pwd)
PKG=$NATIVE/tests/jvm/linked-client
OUT=$(mktemp -d)
trap 'kill $SERVER 2>/dev/null || true; rm -rf "$OUT"' EXIT
node "$HERE/server.mjs" > "$OUT/server.log" &
SERVER=$!
until grep -q listening "$OUT/server.log" 2>/dev/null; do sleep 0.1; done
BASE="http://127.0.0.1:$(awk '{print $2}' "$OUT/server.log")"

echo "== TypeScript backend"
mkdir -p "$OUT/pkg-ts" && cp -r "$PKG/Package.bloom" "$PKG/Sources" "$OUT/pkg-ts/"
"${BLOOMC:-$BLOOM/packages/bloom-language-compiler/bloomc}" build "$OUT/pkg-ts" --out "$OUT/ts" > /dev/null
node --input-type=module -e "
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
const bloom = process.env.BLOOM;
const compiler = createRequire(join(bloom, 'package.json'))(join(bloom, 'packages/bloom-language-compiler/js/compile.js'));
await build({
  entryPoints: ['$HERE/harness.ts'], bundle: true, platform: 'node', format: 'esm', target: 'node22',
  outfile: '$OUT/harness.mjs', absWorkingDir: bloom, resolveExtensions: ['.web.ts', '.ts', '.js'], nodePaths: [join(bloom, 'node_modules')], logLevel: 'error',
  plugins: [{ name: 'bloom', setup(b) {
    b.onResolve({ filter: /^react(-native)?\$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const no = () => { throw new Error(\"no React here\"); }; export const useSyncExternalStore = no, Platform = { OS: \"web\" }, TurboModuleRegistry = { get: no };', loader: 'js' }));
    b.onResolve({ filter: /linked-client\/.*\.bloom\$/ }, (a) => ({ path: a.path.replace(/.*linked-client/, '$OUT/pkg-ts') }));
    b.onLoad({ filter: /\.bloom\$/ }, (a) => ({ contents: compiler.compileBloomModule(readFileSync(a.path, 'utf8'), a.path, { root: '$OUT/pkg-ts' }).code, loader: 'ts', resolveDir: dirname(a.path) }));
  } }],
});
"
node "$OUT/harness.mjs" "$BASE" | tee "$OUT/ts.txt"

echo "== Kotlin backend"
mkdir -p "$OUT/pkg-kt" && cp -r "$PKG/Package.bloom" "$PKG/Sources" "$OUT/pkg-kt/"
"$BLOOM_NATIVE" emit --target kotlin-compose "$OUT/pkg-kt" --std HTTP,JSON,Concurrency,Time,URL,Core --out "$OUT/kt" 2>&1 | tail -1
# Concurrency's Task and Channel are not in the Kotlin runtime yet: the part this program reaches, by hand.
rm "$OUT/kt/so/oxy/bloom/std/Concurrency.kt"
STD=$NATIVE/runtime/android/so/oxy/bloom/std
mkdir -p "$OUT/shim"
for f in TimeExterns LocalizationExterns; do
  sed 's/android\.icu\./com.ibm.icu./g; s/android\.os\.Build\.VERSION\.SDK_INT/34/g' "$STD/$f.kt" > "$OUT/shim/$f.kt"
done
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES:$ICU4J" -d "$OUT/classes" \
  $(find "$OUT/kt" -name '*.kt') "$STD"/{Std,Builtins,Externs,InPlace,KeyPaths,Tuples,HttpExterns}.kt "$OUT"/shim/*.kt \
  "$PKG"/jvm/*.kt "$NATIVE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs}.kt "$HERE/StateStubs.kt" 2>&1 | grep -v "^warning" || true
java -cp "$OUT/classes:$STDLIB:$COROUTINES:$ICU4J" LinkedClientConformanceKt "$BASE" | tee "$OUT/kt.txt"
echo "class bytes: the program $(du -sb "$OUT/classes/bloom" | cut -f1), the std it compiled with $(du -sb "$OUT/classes/so" | cut -f1) (JVM .class, before R8/dex)"

echo "== Same lines"
if diff <(grep -v -e '^decode' -e '^class' "$OUT/ts.txt") <(grep -v -e '^decode' -e '^class' "$OUT/kt.txt"); then echo "yes"; else echo "NO: the backends disagree"; exit 1; fi
