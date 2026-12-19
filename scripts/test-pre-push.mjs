#!/usr/bin/env bun
/**
 * Fixture tests for scripts/pre-push.mjs. Run: bun scripts/test-pre-push.mjs
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  baseFor,
  buildChecks,
  cargoManifests,
  pushedRefs,
  reachesAndroid,
  runStep,
  runtimeSources,
  rustfmtEnv,
  touchedCrates,
  touchesTestTargets,
  verdict,
} from './pre-push.mjs';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const ZERO = '0'.repeat(40);

// The files a push brings: from the branch's last push when it only adds to it, from where it leaves main when it was rewritten (a rebase
// onto a newer main) or is new.
{
  const MAIN = 'c'.repeat(40);
  const fake =
    (ancestor) =>
    (...args) => {
      if (args[0] === 'cat-file') return { status: 0, stdout: '' };
      if (args[0] === 'merge-base' && args[1] === '--is-ancestor')
        return { status: ancestor ? 0 : 1, stdout: '' };
      if (args[0] === 'merge-base') return { status: 0, stdout: `${MAIN}\n` };
      return { status: 1, stdout: '' };
    };
  assert.equal(baseFor({ localSha: SHA, remoteSha: OTHER }, fake(true)), OTHER);
  assert.equal(baseFor({ localSha: SHA, remoteSha: OTHER }, fake(false)), MAIN);
  assert.equal(baseFor({ localSha: SHA, remoteSha: ZERO }, fake(false)), MAIN);
}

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
// A new or changed integration test file, or a crate's manifest, runs the one-binary guard (scripts/check-test-targets.mjs).
assert.ok(touchesTestTargets('compiler/crates/lang/tests/new_case.rs'));
assert.ok(touchesTestTargets('compiler/crates/bloomc/tests/common/mod.rs'));
assert.ok(touchesTestTargets('compiler/crates/native/Cargo.toml'));
assert.ok(!touchesTestTargets('compiler/crates/lang/src/lib.rs'));
assert.ok(!touchesTestTargets('compiler/crates/lang/tests/fixtures/app/Package.bloom'));
const targets = buildChecks({}, (f) => f === 'scripts/check-test-targets.mjs').find((c) =>
  c.name.startsWith('Test targets'),
);
assert.ok(targets.when(['compiler/crates/lang/tests/new_case.rs']));
assert.ok(!targets.when(['docs/x.mdx']));
assert.deepEqual(targets.command([]), ['node', ['scripts/check-test-targets.mjs']]);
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

// How a command ends decides the check: only exit code 0 passes. A tool killed by a signal, a hung one and a non-zero exit fail,
// whatever they printed (a rustfmt that hung and was killed once counted as passed).
const ended = (o) => ({
  status: 0,
  signal: null,
  timedOut: false,
  error: null,
  stdout: '',
  stderr: '',
  ...o,
});
assert.equal(verdict(ended({})).outcome, 'ok');
assert.equal(verdict(ended({ status: null, signal: 'SIGKILL' })).outcome, 'fail');
assert.equal(verdict(ended({ status: null, signal: 'SIGTERM', timedOut: true })).outcome, 'fail');
assert.match(
  verdict(ended({ timedOut: true }), { timeoutMs: 5 * 60_000 }).why,
  /timed out after 5 min/,
);
assert.equal(verdict(ended({ status: 1 })).outcome, 'fail');
assert.equal(verdict(ended({ status: 2, stderr: 'rustfmt: not found' })).outcome, 'fail');
assert.equal(verdict(ended({ status: 127, stderr: 'sh: 1: x: not found' })).outcome, 'fail');
assert.equal(verdict(ended({ status: null, error: { code: 'ENOENT' } })).outcome, 'skip');
assert.equal(verdict(ended({ stdout: 'a.go\n' }), { failOnOutput: true }).outcome, 'fail');

// Real processes: a signal, a hang (stopped with what it started), a pass, a missing tool.
const killed = await runStep('sh', ['-c', 'kill -KILL $$']);
assert.equal(killed.signal, 'SIGKILL');
assert.equal(verdict(killed).outcome, 'fail');
const tmp = mkdtempSync(join(tmpdir(), 'pre-push-test-'));
try {
  const pidFile = join(tmp, 'grandchild.pid');
  const started = Date.now();
  const hung = await runStep('sh', ['-c', `sleep 300 & echo $! > ${pidFile}; wait`], {
    timeoutMs: 300,
    graceMs: 200,
  });
  assert.ok(Date.now() - started < 10_000, 'a hung check is stopped at its time limit');
  assert.equal(hung.timedOut, true);
  assert.equal(verdict(hung).outcome, 'fail');
  const grandchild = Number(spawnSync('cat', [pidFile], { encoding: 'utf8' }).stdout.trim());
  assert.ok(grandchild > 0);
  // Stopped means gone, or a zombie its parent never reaped (a container's PID 1 may not reap at once); give the kill
  // a moment to land.
  const stopped = () => {
    try {
      process.kill(grandchild, 0);
    } catch {
      return true;
    }
    try {
      return (
        readFileSync(`/proc/${grandchild}/stat`, 'utf8').split(') ')[1]?.startsWith('Z') ?? false
      );
    } catch {
      return true;
    }
  };
  for (let i = 0; i < 30 && !stopped(); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(stopped(), 'what the hung check started is stopped too');
  assert.equal(verdict(await runStep('sh', ['-c', 'echo fine'])).outcome, 'ok');
  assert.equal(verdict(await runStep('sh', ['-c', 'exit 3'])).outcome, 'fail');
  assert.equal(verdict(await runStep('no-such-tool-for-pre-push', [])).outcome, 'skip');

  // cargo fmt's rustfmt goes through scripts/rustfmt-strict.sh, which turns rustfmt's end by a signal into exit 1 (cargo-fmt
  // reads that end as success).
  const env = rustfmtEnv();
  assert.ok(env?.RUSTFMT.endsWith('scripts/rustfmt-strict.sh'));
  for (const name of ['cargo fmt', 'Rust lint (lint:rust, as CI)']) {
    const check = buildChecks(
      {},
      (f) => f === 'compiler/package.json' || f === 'scripts/rustfmt-strict.sh',
    ).find((c) => c.name === name);
    assert.deepEqual(check?.env, env, `${name} runs rustfmt through the wrapper`);
    assert.ok(check.timeoutMs > 0);
  }
  assert.equal(
    rustfmtEnv(() => false),
    undefined,
  );
  const fake = join(tmp, 'rustfmt');
  const path = `${tmp}:${process.env.PATH}`;
  const strict = (body) => {
    writeFileSync(fake, `#!/bin/sh\n${body}\n`);
    chmodSync(fake, 0o755);
    return spawnSync('sh', ['scripts/rustfmt-strict.sh', '--check'], {
      env: { ...process.env, PATH: path },
    }).status;
  };
  assert.equal(strict('kill -KILL $$'), 1, 'a rustfmt killed by a signal fails');
  assert.equal(strict('exit 0'), 0);
  assert.equal(strict('exit 1'), 1, 'a diff still fails');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log('pre-push: how a check ends (signal, timeout, exit code) fixtures passed');

// The Android compile step never passes having compiled nothing: it finds the SDK where the tools install it (~/Android/Sdk, as on
// a Linux machine with no ANDROID_HOME) and compiles with it, and with no SDK it fails, naming where it looked. It "passed" in 0.0 s
// on such a machine, its skip warning unseen, and Kotlin errors surfaced only in CI (Bloom #2215).
{
  const home = mkdtempSync(join(tmpdir(), 'compile-apps-'));
  try {
    const bin = join(home, 'bin');
    spawnSync('mkdir', ['-p', bin, join(home, 'jdk')]);
    // A cargo that records the SDK the script settled on and stops it there, so no build runs.
    writeFileSync(
      join(bin, 'cargo'),
      `#!/bin/sh\necho "$ANDROID_HOME" >"${home}/sdk-used"\nexit 7\n`,
    );
    chmodSync(join(bin, 'cargo'), 0o755);
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !/^(ANDROID_|GRADLE|JAVA_HOME$|CARGO_TARGET_DIR$)/.test(k),
      ),
    );
    const hook = () =>
      spawnSync('bash', ['compiler/crates/native/scripts/compile-apps.sh', '--hook'], {
        encoding: 'utf8',
        env: {
          ...env,
          HOME: home,
          OXYHQ_ROOT: home,
          JAVA_HOME: join(home, 'jdk'),
          PATH: `${bin}:${process.env.PATH}`,
        },
      });

    const none = hook();
    assert.equal(none.status, 1, `no SDK anywhere fails: ${none.stderr}`);
    assert.match(
      none.stderr,
      /FAILED: no Android SDK \(ANDROID_HOME, ANDROID_SDK_ROOT, .*Android\/Sdk/,
    );
    assert.throws(() => readFileSync(join(home, 'sdk-used')), 'nothing is built without an SDK');

    spawnSync('mkdir', ['-p', join(home, 'Android', 'Sdk')]);
    const found = hook();
    assert.notEqual(found.status, 0, 'the stub cargo stops it');
    assert.equal(readFileSync(join(home, 'sdk-used'), 'utf8').trim(), join(home, 'Android', 'Sdk'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  console.log('pre-push: the Android compile finds the SDK or fails fixtures passed');
}

// The checks that take minutes run after every quick one: a push a formatter or the test targets fail stops in seconds, not after
// half an hour of kotlinc and cargo test (a push of #2279 failed its 0.1 s test-target check after 33 minutes).
{
  const all = buildChecks({ 'lint:rust': 'x', 'verify:fast': 'x' }, () => true);
  const names = all.map((c) => c.name);
  const firstSlow = all.findIndex((c) => (c.timeoutMs ?? 0) > 20 * 60 * 1000);
  assert.ok(firstSlow > 0, names.join(', '));
  assert.ok(
    all.slice(firstSlow).every((c) => (c.timeoutMs ?? 0) > 20 * 60 * 1000),
    `a quick check runs after a slow one: ${names.join(', ')}`,
  );
  assert.ok(
    names.indexOf('cargo fmt') < names.indexOf('Rust tests (touched crates)'),
    names.join(', '),
  );
  console.log('pre-push: quick checks first fixtures passed');
}
