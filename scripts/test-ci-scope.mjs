// node --test scripts/test-ci-scope.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ALL_VARIANTS, decide } from './ci-scope.mjs';

const full = { jest: true, variants: ALL_VARIANTS };

test('an undecidable or empty diff runs everything', () => {
  assert.deepEqual(decide(null), full);
  assert.deepEqual(decide([]), full);
});

test('a language-only change skips Jest and the host Android variants, never default', () => {
  assert.deepEqual(
    decide(['packages/bloom-language-compiler/crates/native/src/lib.rs', 'changes/x.md']),
    {
      jest: false,
      variants: ['default'],
    },
  );
});

test('docs reach Jest (it scans docs/**), but not the host Android builds', () => {
  assert.deepEqual(decide(['docs/bloom-ir.mdx', 'packages/bloom-language/src/a.ts']), {
    jest: true,
    variants: ['default'],
  });
  assert.deepEqual(decide(['README.md']), { jest: true, variants: ['default'] });
});

test('one path the allowlist does not name runs everything', () => {
  for (const path of [
    'src/Button.tsx',
    'android/src/Foo.kt',
    'bun.lock',
    'package.json',
    '.github/workflows/validate.yml',
    'scripts/native-check/build.gradle',
    'packages/bloom-data/src/x.ts',
    'packages/bloom-lens/src/x.ts',
    'packages/bloom-language-extra/x.ts',
    'something/new.ts',
  ]) {
    assert.deepEqual(decide(['packages/bloom-language/src/a.ts', path]), full, path);
  }
});

test('the allowlist stays out of everything Jest reads', () => {
  // The language paths must not appear in the Jest suite's own sources.
  const dir = new URL('../src/__tests__/', import.meta.url).pathname;
  for (const name of readdirSync(dir)) {
    if (!/\.(ts|tsx)$/.test(name)) continue;
    const text = readFileSync(join(dir, name), 'utf8');
    assert.ok(
      !/packages\/(bloom-language|bloom-vscode|tree-sitter-bloom|bloom-tmlanguage|highlightjs-bloom|prism-bloom)/.test(
        text,
      ),
      name,
    );
  }
});
