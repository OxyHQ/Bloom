// Writes the native runtimes' shape tables (`tables.ts`): the silhouettes and the spinner's frames, for Kotlin and SwiftUI.
//   bun runtime/web/scripts/shapes/bake.ts [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { renderKotlin, renderSwift } from './tables';

const here = (path: string) => new URL(path, import.meta.url).pathname;
export const KOTLIN = here('../../../android/so/oxy/bloom/ui/ShapeTables.generated.kt');
export const SWIFT = here('../../../ios/Sources/BloomUI/Generated/ShapeTables.generated.swift');
const check = process.argv.includes('--check');

let stale = false;
for (const [path, text] of [
  [KOTLIN, renderKotlin()],
  [SWIFT, renderSwift()],
] as const) {
  let current = '';
  try {
    current = readFileSync(path, 'utf8');
  } catch {}
  if (current === text) continue;
  if (check) {
    console.error(`stale: ${path} (run bun runtime/web/scripts/shapes/bake.ts)`);
    stale = true;
  } else {
    writeFileSync(path, text);
    console.log(`wrote ${path}`);
  }
}
if (stale) process.exit(1);
