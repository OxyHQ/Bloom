#!/usr/bin/env bash
# Type-checks the standard library's emitted TS with tsc, with its runtime.ts.
# `cargo test -p bloom_lang --test stdlib` writes it (target/tmp/stdlib/compiles/.bloom/std/Bloom).
# Run from anywhere: crates/lang/tests/tsc/check-stdlib.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
compiler="$(cd "$here/../../../.." && pwd)"
repo="$(cd "$compiler/.." && pwd)"
std="${CARGO_TARGET_TMPDIR:-${CARGO_TARGET_DIR:-$repo/target}/tmp}/stdlib/compiles/.bloom/std/Bloom"
if [ ! -f "$std/Core.ts" ]; then
  echo "no emitted standard library at $std: run cargo test -p bloom_lang --test stdlib first" >&2
  exit 1
fi
out="$here/out-stdlib"
rm -rf "$out" && mkdir -p "$out"
# The runtime files (runtime.ts, routing.ts, …) as written, the emitted files beside them.
cp "$repo"/stdlib/Bloom/*.ts "$out/"
# The data layer `models.ts` stands on (`data/`), as the compiler writes it beside it.
cp -R "$repo"/stdlib/Bloom/data "$out/data"
# The standard library's `text.ts` (embedded): a re-export of the language's `/text`.
cp "$std/text.ts" "$out/text.ts"
# The language's runtime, as far as the standard library names it.
cat > "$out/bloom-language.d.ts" <<'TS'
declare module '@oxy.so/bloom-language' {
  // What a bridge or a router hands back is one view: the DOM runtime's node, which the emitted modules type their views with.
  export type Child = import('@oxy.so/bloom-language/dom').Node;
  export type Binding<T> = readonly [value: T, set: (value: T) => void];
  export type IconComponent = import('react').ComponentType<{ width?: number; height?: number; fill?: string }>;
  export function Embed(content: unknown): Child;
  // The stacks a standard library view draws (QRCode.bloom's `QRCodeView`), with the modifiers it chains.
  export interface StackNode { readonly kind: string; frame(size: { width?: number; height?: number }): StackNode; background(color: string): StackNode; spacing(space: string | number): StackNode; padding(space: string | number): StackNode }
  export function VStack(...children: Child[]): StackNode;
  export function HStack(...children: Child[]): StackNode;
  // A stateless one-node view (Island.bloom's `Island`): the emitter's `inlineView`.
  export function inlineView<P extends object = Record<string, never>>(body: (props: P) => Child): (props: P) => Child;
  export function toElement(view: Child): import('react').ReactElement | null;
  export function characterCount(s: string): number;
  export function characterSlice(s: string, start: number, end?: number): string;
  export function characters(s: string): string[];
  export function characterOffset(s: string, u: number): number;
  export function utf16Offset(s: string, n: number): number;
  export class Observable {
    $set(field: string, value: unknown): void;
    $subscribe(fields: readonly string[], listener: () => void): () => void;
  }
  export function useObserved(model: Observable, fields: readonly string[]): number;
  export function view<P extends object = Record<string, never>>(body: (props: P) => Child): (props: P) => Child;
}
// The values a module imports from the entry that exports them (`/core`, `/text`), as the root's.
declare module '@oxy.so/bloom-language/core' {
  export * from '@oxy.so/bloom-language';
}
declare module '@oxy.so/bloom-language/text' {
  export function characterCount(s: string): number;
  export function characterSlice(s: string, start: number, end?: number): string;
  export function characters(s: string): string[];
  export function characterOffset(s: string, u: number): number;
  export function utf16Offset(s: string, n: number): number;
  export function characterBoundaries(s: string): readonly number[];
  export function hashKey(value: unknown): string;
  export class KeyedMap<K, V> extends Map<K, V> {}
  export class KeyedSet<T> extends Set<T> {}
}
declare module '@oxy.so/bloom-language/video-view' {
  export function videoAttach(model: object, url?: string): void;
  export function videoPlay(model: object): void;
  export function videoPause(model: object): void;
  export function videoSeek(model: object, seconds: number): void;
  export function videoKeep(model: object, on: boolean, superseded?: (() => unknown) | null): void;
}
TS
for ts in "$std"/*.ts; do
  name="$(basename "$ts")"
  [ -f "$repo/stdlib/Bloom/$name" ] && continue
  # tsc reads `./Core.bloom` as the module `./Core`, which the copy is.
  sed -E 's/from "\.\/([A-Za-z]+)\.bloom"/from ".\/\1"/' "$ts" > "$out/$name"
done
# Package-compiled fixtures (tests/fixtures/stdlib), against the standard library they import: an
# `@unknownCase` enum's case outside its TS union, compared and built as the enum.
for snap in unknown-case; do
  sed -E 's/from "\.\.\/\.\.\/\.bloom\/std\/Bloom\/([A-Za-z]+)\.bloom"/from ".\/\1"/' \
    "$here/../fixtures/stdlib/$snap.ts.snap" > "$out/fixture-$snap.ts"
done
tsc="${TSC:-$repo/node_modules/.bin/tsc}"
cat > "$out/tsconfig.json" <<JSON
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "target": "ES2022",
    "lib": ["ES2022", "DOM"],
    "module": "ES2022",
    "moduleResolution": "bundler",
    "skipLibCheck": true,
    "isolatedModules": true,
    "noUncheckedIndexedAccess": true,
    "types": []
  },
  "include": ["*.ts"]
}
JSON
# The DOM runtime's own sources (`@oxy.so/bloom-language/dom` resolves to `runtime/web/src`) are checked by its package, under its
# own tsconfig, as check.sh leaves them: only the standard library's files, emitted and written, are this check's. tsc prints paths
# relative to where it runs, so the standard library's start with no `../`.
log="$(cd "$out" && "$tsc" -p tsconfig.json 2>&1 || true)"
mine="$(printf '%s\n' "$log" | awk '/^[^ .][^ ]*\([0-9]+,[0-9]+\): / { keep = 1; print; next } /^ / { if (keep) print; next } { keep = 0 }')"
if [ -n "$mine" ]; then
  printf '%s\n' "$mine"
  exit 1
fi
if printf '%s\n' "$log" | grep -q 'error TS' && ! printf '%s\n' "$log" | grep -q '^\.\./'; then
  # An error tsc reports with no file (a broken tsconfig): never a pass.
  printf '%s\n' "$log"
  exit 1
fi
echo "tsc: the standard library's $(ls "$out"/*.ts | wc -l) files type-check"
