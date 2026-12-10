#!/usr/bin/env bun
/**
 * Fixture tests for scripts/pre-push.mjs. Run: bun scripts/test-pre-push.mjs
 */

import assert from 'node:assert/strict';
import {
  buildChecks,
  cargoManifests,
  pushedRefs,
  reachesAndroid,
  runtimeSources,
  touchedCrates,
} from './pre-push.mjs';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const ZERO = '0'.repeat(40);

assert.deepEqual(pushedRefs(`refs/heads/x ${SHA} refs/heads/x ${OTHER}\n`), [
  { localSha: SHA, remoteSha: OTHER },
]);
assert.deepEqual(pushedRefs(`refs/heads/new ${SHA} refs/heads/new ${ZERO}\n`), [
  { localSha: SHA, remoteSha: ZERO },
]);
// `git push origin HEAD` hands the hook `HEAD`, not `refs/heads/<name>`.
assert.deepEqual(pushedRefs(`HEAD ${SHA} refs/heads/x ${OTHER}\n`), [
  { localSha: SHA, remoteSha: OTHER },
]);
// A delete, a tag and an empty push are never checked.
assert.deepEqual(pushedRefs(`(delete) ${ZERO} refs/heads/gone ${OTHER}\n`), []);
assert.deepEqual(pushedRefs(`refs/heads/x ${ZERO} refs/heads/x ${OTHER}\n`), []);
assert.deepEqual(pushedRefs(`refs/tags/v1 ${SHA} refs/tags/v1 ${ZERO}\n`), []);
assert.deepEqual(pushedRefs(''), []);

const LANGUAGE_CHECKS = /gofmt|cargo|terraform|ruff|Rust tests|DOM runtime tests/;
const names = (scripts, files) =>
  buildChecks(scripts, (f) => files.includes(f))
    .map((c) => c.name)
    .filter((n) => !LANGUAGE_CHECKS.test(n));
assert.deepEqual(names({}, []), ['Biome (changed files)']);
assert.deepEqual(names({ 'verify:fast': 'x' }, []), ['Biome (changed files)', 'verify:fast']);
assert.deepEqual(names({}, ['scripts/check-secret-scan.mjs']), [
  'Biome (changed files)',
  'Secret scan',
]);

// The Android apps compile (kotlinc) where the script exists, when the push reaches an Android build.
const APPS = ['compiler/crates/native/scripts/compile-apps.sh'];
assert.deepEqual(names({}, APPS), ['Biome (changed files)', 'Android apps compile (kotlinc)']);
const apps = buildChecks({}, (f) => APPS.includes(f)).find((c) =>
  c.name.startsWith('Android apps'),
);
assert.ok(apps.when(['compiler/crates/native/src/kotlin.rs']));
assert.ok(apps.when(['ui/social/Sources/Stories/StoryModel.bloom']));
assert.deepEqual(apps.command(['ui/x.bloom']), [
  'bash',
  ['compiler/crates/native/scripts/compile-apps.sh', '--hook'],
]);
assert.ok(reachesAndroid('runtime/android/so/oxy/bloom/ui/Video.kt'));
assert.ok(reachesAndroid('stdlib/Bloom/Math.bloom'));
assert.ok(!reachesAndroid('runtime/web/src/video.ts'));
assert.ok(!reachesAndroid('ui/social/README.md'));
assert.ok(!reachesAndroid('docs/bloom-toolchain.mdx'));

const biome = buildChecks({})[0];
assert.ok(biome.when(['a.ts']));
assert.ok(!biome.when(['README.md']));
const [, args] = biome.command(['a.ts', 'b.md', 'c.json', 'd.png']);
assert.deepEqual(args.slice(-2), ['a.ts', 'c.json']);

// Other languages wake only on their own files.
const lang = (files, has = []) =>
  buildChecks({}, (f) => has.includes(f))
    .filter((c) => c.when(files))
    .map((c) => c.name);
assert.deepEqual(lang(['main.go']), ['gofmt (changed files)']);
assert.deepEqual(lang(['crates/a/src/lib.rs']), ['cargo fmt']);
assert.deepEqual(lang(['terraform/main.tf']), ['terraform fmt']);
assert.deepEqual(lang(['a.py']), []);
assert.deepEqual(lang(['a.py'], ['ruff.toml']), ['ruff (changed files)']);
assert.deepEqual(lang(['README.md']), []);
const gofmt = buildChecks({}).find((c) => c.name.startsWith('gofmt'));
assert.equal(gofmt.failOnOutput, true);

// The tests of the crates a push touches: each crate's own, the ones that read the standard library, BloomUI and the runtimes.
const MANIFESTS = {
  'compiler/crates/lang/Cargo.toml': '[package]\nname = "bloom_lang"\n',
  'compiler/crates/native/Cargo.toml': '[package]\nname = "bloom_native"\n',
  'compiler/crates/migrate/Cargo.toml': '[package]\nname = "bloom_migrate"\n',
};
const crates = (files) =>
  touchedCrates(
    files,
    (f) => MANIFESTS[f],
    (f) => f in MANIFESTS,
  );
assert.deepEqual(crates(['compiler/crates/migrate/src/lib.rs']), ['bloom_migrate']);
assert.deepEqual(crates(['compiler/crates/lang/tests/stdlib.rs']), ['bloom_lang']);
assert.deepEqual(crates(['stdlib/Bloom/JSON.bloom']), ['bloom_lang', 'bloom_native']);
assert.deepEqual(crates(['runtime/android/so/oxy/bloom/ui/Views.kt']), ['bloom_native']);
assert.deepEqual(crates(['runtime/web/src/marks.ts']), ['bloom_lang']);
assert.deepEqual(
  crates(['compiler/crates/lang/README.md', 'docs/a.mdx', 'runtime/web/jest.config.js']),
  [],
);
const RUST = ['Cargo.toml', 'compiler/crates/lang/tests/tsc/check-stdlib.sh'];
const rust = buildChecks({}, (f) => RUST.includes(f)).find((c) => c.name.startsWith('Rust tests'));
assert.ok(rust);
assert.ok(!rust.when(['docs/x.mdx']));
const jest = buildChecks({}, (f) => f === 'runtime/web/jest.config.js').find((c) =>
  c.name.startsWith('DOM runtime tests'),
);
assert.deepEqual(
  runtimeSources(['runtime/web/src/marks.ts', 'runtime/web/src/__tests__/marks.test.ts', 'a.ts']),
  ['runtime/web/src/marks.ts'],
);
assert.ok(jest.when(['runtime/web/src/marks.ts']));
assert.ok(!jest.when(['runtime/web/src/__tests__/marks.test.ts']));
assert.deepEqual(jest.command(['runtime/web/src/marks.ts'])[1].slice(-2), [
  '--findRelatedTests',
  'runtime/web/src/marks.ts',
]);

console.log('pre-push: all fixture tests passed');

// cargo fmt names the manifest nearest to each changed .rs file, so a workspace that lives in a
// package directory (no Cargo.toml at the repository root) is still checked.
const manifests = new Set([
  'packages/c/Cargo.toml',
  'packages/c/crates/lang/Cargo.toml',
  'other/Cargo.toml',
]);
const has = (f) => manifests.has(f);
assert.deepEqual(cargoManifests(['packages/c/crates/lang/src/lib.rs'], has), [
  'packages/c/crates/lang/Cargo.toml',
]);
assert.deepEqual(cargoManifests(['packages/c/build.rs'], has), ['packages/c/Cargo.toml']);
assert.deepEqual(
  cargoManifests(
    ['packages/c/crates/lang/src/a.rs', 'packages/c/crates/lang/src/b.rs', 'other/x.rs'],
    has,
  ),
  ['packages/c/crates/lang/Cargo.toml', 'other/Cargo.toml'],
);
assert.deepEqual(cargoManifests(['docs/orphan.rs'], has), []); // no manifest above it: skipped
assert.deepEqual(cargoManifests(['a.ts', 'b.md'], has), []);
const cargo = buildChecks({}).find((c) => c.name === 'cargo fmt');
assert.deepEqual(cargo.commands(['packages/c/build.rs']).length >= 0, true);
console.log('pre-push: cargo manifest fixtures passed');
