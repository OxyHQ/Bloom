// node --test scripts/test-check-generated.mjs: a generated file is edited only by its generator (scripts/check-generated.mjs).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { editedByHand, relevantGenerators } from './check-generated.mjs';

test('a generated file no generator writes is an edit by hand', () => {
  assert.deepEqual(editedByHand(['runtime/web/src/markdown-parser.generated.js']), [
    'runtime/web/src/markdown-parser.generated.js',
  ]);
  assert.deepEqual(editedByHand(['runtime/web/src/some-new-bundle.generated.js']), [
    'runtime/web/src/some-new-bundle.generated.js',
  ]);
});

test("a generator's own output, or one a test holds, is not", () => {
  assert.deepEqual(
    editedByHand([
      'runtime/web/src/styles.generated.ts',
      'runtime/android/so/oxy/bloom/ui/BloomTheme.generated.kt',
      'runtime/ios/Sources/BloomTheme/Generated/BloomThemeTokens.generated.swift',
      'runtime/android/so/oxy/bloom/ui/AgentAvatarPresets.generated.kt',
      'runtime/web/src/paint-engine/theme/color-presets.ts',
    ]),
    [],
  );
});

test('an output of a generator makes it run, as its sources do', () => {
  const names = (files) => relevantGenerators(files).map((g) => g.name);
  assert.ok(
    names(['runtime/ios/Sources/BloomTheme/Generated/BloomThemeTokens.generated.swift']).some((n) =>
      n.startsWith('Paint engine'),
    ),
  );
  assert.ok(
    names(['runtime/web/src/paint-engine/theme/color-policy.ts']).some((n) =>
      n.startsWith('Paint engine'),
    ),
  );
  assert.ok(
    names(['runtime/web/src/paint-engine/theme/color-policy.ts']).some((n) =>
      n.startsWith('DOM stylesheet'),
    ),
  );
  assert.deepEqual(names(['README.md']), []);
});

test('every committed generated file has its generator: the guard holds no exception', () => {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
  assert.deepEqual(editedByHand(files.filter((f) => /\.generated\./.test(f))), []);
});
