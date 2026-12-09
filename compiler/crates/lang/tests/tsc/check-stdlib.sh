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
# The runtime files (runtime.ts, routing.ts, router.ts, …) as written, the emitted files beside them.
cp "$repo"/stdlib/Bloom/*.ts "$out/"
# The data layer `models.ts` stands on (`data/`), as the compiler writes it beside it.
cp -R "$repo"/stdlib/Bloom/data "$out/data"
# The standard library's `text.ts` (embedded): a re-export of the language's `/text`.
cp "$std/text.ts" "$out/text.ts"
# The language's runtime, as far as the standard library names it.
cat > "$out/bloom-language.d.ts" <<'TS'
declare module '@oxy.so/bloom-language' {
  export type Child = { readonly kind: string } | string | number | null | undefined | Node;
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
}
TS
# What the Bloom router (router.ts) draws with beyond React and React Native, as far as it
# names it.
cat > "$out/router-deps.d.ts" <<'TS'
declare module 'react-native-pager-view' {
  import { Component } from 'react';
  export default class PagerView extends Component<Record<string, unknown>> {
    setPage(index: number): void;
  }
}
declare module 'react-native-reanimated' {
  export function useSharedValue<T>(initial: T): { value: T };
}
declare module 'react-native-screens' {
  import type { ComponentType } from 'react';
  export const ScreenStack: ComponentType<Record<string, unknown>>;
  export const ScreenStackItem: ComponentType<Record<string, unknown>>;
}
declare module '@oxy.so/bloom/bottom-bar' {
  import type { ComponentType } from 'react';
  export const BottomBar: ComponentType<Record<string, unknown>>;
}
declare module '@oxy.so/bloom-language/screen-host' {
  import type { ReactNode } from 'react';
  import type { Child } from '@oxy.so/bloom-language';
  export function drawScreen(
    root: Child,
    options?: { readonly back?: () => void; readonly throughViews?: boolean },
  ): ReactNode;
}
declare module '@oxy.so/bloom/color-presets' {
  // The preset registry's names (colors.ts, `ColorPresets.bloom`'s lists).
  export const APP_COLOR_NAMES: readonly string[];
  export const HANDLE_COLOR_NAMES: readonly string[];
  export const PREMIUM_COLOR_NAMES: readonly string[];
}
declare module '@oxy.so/bloom/theme' {
  export function useThemeColor(key: string): string;
  // What an illustration (illustration-canvas.ts) paints with.
  export function useTheme(): {
    colors: { primaryLight: string; tint: string; secondary: string; vivid?: string };
  };
  export function parseRgb(color: string): { r: number; g: number; b: number } | null;
}
// What an illustration (illustration-canvas.ts) draws with, as far as it names it.
declare module 'react-native-svg' {
  import type { ComponentType } from 'react';
  type Props = Record<string, unknown>;
  export const Svg: ComponentType<Props>;
  export const G: ComponentType<Props>;
  export const Defs: ComponentType<Props>;
  export const ClipPath: ComponentType<Props>;
  export const LinearGradient: ComponentType<Props>;
  export const Stop: ComponentType<Props>;
  export const Path: ComponentType<Props>;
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
if (cd "$out" && "$tsc" -p tsconfig.json); then
  echo "tsc: the standard library's $(ls "$out"/*.ts | wc -l) files type-check"
else
  exit 1
fi
