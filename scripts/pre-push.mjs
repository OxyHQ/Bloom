#!/usr/bin/env bun
/**
 * The fast checks, on the developer's own machine, before a push leaves it. A push
 * that fails one never reaches GitHub, so it never becomes a pull request, takes
 * no CI slot and expels no merge-queue entry (docs/engineering/pre-push-verify.md).
 *
 * It is the FIRST filter, not the gate: CI still runs everything, because a hook
 * can be skipped and differs per machine. It runs only what costs seconds and
 * needs no network or database, so it is a cheaper subset of `bun run check`
 * (what CI runs, about 20 minutes here), run on the files the push changes.
 *
 *   git push                         git runs it (core.hooksPath = scripts/git-hooks)
 *   bun scripts/pre-push.mjs --all   by hand, against origin/<default branch>
 *   OXY_SKIP_PRE_PUSH=1 git push     skip it, once
 *
 * What it runs: Biome on the files the push changes, then the repo's own
 * `verify:fast` package script when it defines one (put the repo's fast guards
 * there), then the secret scan when the repo has `scripts/check-secret-scan.mjs`.
 * Bloom's own: the generated files the push touches, that each crate's integration tests are
 * one binary that reaches every test file (scripts/check-test-targets.mjs), the Android apps' kotlinc,
 * the tests of the Cargo crates it touches (with the standard library's tsc), and
 * the DOM runtime's Jest tests related to what it changes.
 *
 * It FAILS CLOSED when a check fails: a non-zero exit, an end by a signal, or a
 * run longer than the check's time limit (a hung tool is stopped, with everything
 * it started, and fails). A tool that is not installed (it cannot be started), an
 * unreachable base or an unexpected error lets the push through with a warning.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { editedByHand, relevantGenerators } from './check-generated.mjs';

const ZERO = /^0+$/;
const BIOME_FILES = /\.(m?[jt]sx?|jsonc?|css)$/;
const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    // A test suite's output (cargo, Jest) passes the default 1 MiB, which would kill it and read as "cannot run".
    maxBuffer: 256 * 1024 * 1024,
    ...opts,
  });
const git = (...args) => run('git', args);

const MINUTE = 60_000;
/** How long a check may run before it fails. A check that needs longer names its own `timeoutMs`. */
export const DEFAULT_TIMEOUT_MS = 20 * MINUTE;
/** Between the SIGTERM a timed-out check's process group gets and the SIGKILL that follows. */
const KILL_GRACE_MS = 10_000;
/** The process groups of the checks running now, stopped with the hook (Ctrl-C) since they run in their own group. */
const running = new Set();

/**
 * Runs one command of a check in its own process group, so a timeout stops it and everything it started (cargo's rustfmt,
 * Gradle's workers), and resolves with how it ended: `{ status, signal, timedOut, error, stdout, stderr }`.
 */
export function runStep(
  cmd,
  args,
  { timeoutMs = DEFAULT_TIMEOUT_MS, env, graceMs = KILL_GRACE_MS } = {},
) {
  return new Promise((done) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: env ? { ...process.env, ...env } : process.env,
    });
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    const group = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    };
    let timedOut = false;
    let killer;
    const timer = setTimeout(() => {
      timedOut = true;
      group('SIGTERM');
      killer = setTimeout(() => group('SIGKILL'), graceMs);
    }, timeoutMs);
    let error = null;
    child.on('error', (e) => {
      error = e;
    });
    if (child.pid) running.add(child.pid);
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      clearTimeout(killer);
      if (timedOut) group('SIGKILL');
      running.delete(child.pid);
      done({
        status,
        signal,
        timedOut,
        error,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      });
    });
  });
}

/**
 * How a check's command counts: `ok`, `fail`, or `skip` (its tool could not be started). Only an exit code 0 passes: a
 * non-zero code, an end by a signal (a killed tool) and a timeout fail, whatever the output says.
 */
export function verdict(result, check = {}) {
  if (result.timedOut) {
    const minutes = Math.round((check.timeoutMs ?? DEFAULT_TIMEOUT_MS) / MINUTE);
    return { outcome: 'fail', why: `timed out after ${minutes} min and was stopped` };
  }
  if (result.signal) return { outcome: 'fail', why: `ended by ${result.signal}` };
  // The tool could not be started (not installed here): Node and Bun report it as an `error` with no real exit.
  if (result.error)
    return { outcome: 'skip', why: `cannot run (${result.error.code ?? result.error.message})` };
  if (result.status !== 0) {
    const hint = result.status === 127 ? ': a command was not found (run bun install?)' : '';
    return { outcome: 'fail', why: `exit code ${result.status}${hint}` };
  }
  if (check.failOnOutput && result.stdout.trim()) return { outcome: 'fail', why: 'not formatted' };
  return { outcome: 'ok' };
}

/**
 * cargo fmt's rustfmt (`RUSTFMT`), through a wrapper that fails when rustfmt is ended by a signal: cargo-fmt reads such an end as
 * success, so a rustfmt that hung and was killed passed. Absent in a repository without the wrapper.
 */
export function rustfmtEnv(hasFile = existsSync) {
  return hasFile('scripts/rustfmt-strict.sh')
    ? { RUSTFMT: resolve('scripts/rustfmt-strict.sh') }
    : undefined;
}

function packageScripts() {
  try {
    return JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {};
  } catch {
    return {};
  }
}

/**
 * The `Cargo.toml` nearest to each changed `.rs` file, deduplicated. `cargo fmt` run from the
 * repository root finds no manifest when the workspace lives in a package directory, so each
 * check names its manifest with `--manifest-path`. A file with no manifest above it is skipped.
 */
export function cargoManifests(files, exists = existsSync) {
  const found = new Set();
  for (const file of files) {
    if (!file.endsWith('.rs')) continue;
    const parts = file.split('/');
    for (let i = parts.length - 1; i >= 0; i--) {
      const manifest = [...parts.slice(0, i), 'Cargo.toml'].join('/');
      if (exists(manifest)) {
        found.add(manifest);
        break;
      }
    }
  }
  return [...found];
}

/**
 * Whether a changed file reaches what an Android build emits or compiles: the compiler's checker, Kotlin backend and CLI, the
 * Android runtime, the standard library, BloomUI and BloomSocial, and the examples (not their docs).
 */
export function reachesAndroid(file) {
  if (/\.mdx?$/.test(file)) return false;
  return /^(compiler\/crates\/(lang|native|bloomc)\/|runtime\/android\/|stdlib\/|ui\/|examples\/)/.test(
    file,
  );
}

/**
 * The Cargo packages whose own tests a push touches: each crate a changed file is in (`compiler/crates/<dir>/`, its package's name
 * from its `Cargo.toml`), and the crates whose tests read what else it changes (the standard library, BloomUI and the examples are
 * compiled by `bloom_lang`'s and `bloom_native`'s tests; the Android runtime is read by `bloom_native`'s; the DOM runtime by
 * `bloom_lang`'s). Not their dependents: CI runs the whole workspace on every push to `bloom` and `main`. Docs touch none.
 */
export function touchedCrates(files, read = (f) => readFileSync(f, 'utf8'), exists = existsSync) {
  const dirs = new Set();
  for (const file of files) {
    if (/\.mdx?$/.test(file)) continue;
    const crate = /^compiler\/crates\/([^/]+)\//.exec(file);
    if (crate) dirs.add(crate[1]);
    if (/^(stdlib|ui|examples)\//.test(file)) {
      dirs.add('lang');
      dirs.add('native');
    }
    if (/^runtime\/android\//.test(file)) dirs.add('native');
    if (/^runtime\/web\/src\//.test(file)) dirs.add('lang');
  }
  const names = [];
  for (const dir of [...dirs].sort()) {
    const manifest = `compiler/crates/${dir}/Cargo.toml`;
    if (!exists(manifest)) continue;
    const name = /^name\s*=\s*"([^"]+)"/m.exec(read(manifest))?.[1];
    if (name) names.push(name);
  }
  return names;
}

/** Whether a changed file is a crate's integration test or manifest, which decide what its one test binary holds. */
export function touchesTestTargets(file) {
  return /^compiler\/crates\/[^/]+\/(tests\/.*\.rs|Cargo\.toml)$/.test(file);
}

/** The DOM runtime's sources a push changes, whose related Jest tests it runs (`jest --findRelatedTests`). */
export function runtimeSources(files) {
  return files.filter((f) => /^runtime\/web\/src\/.+\.ts$/.test(f) && !f.includes('/__tests__/'));
}

/** The checks, each with the changed files that make it relevant. */
export function buildChecks(scripts, hasFile = existsSync) {
  const checks = [
    {
      name: 'Biome (changed files)',
      when: (files) => files.some((f) => BIOME_FILES.test(f)),
      command: (files) => [
        'bunx',
        [
          '--no-install',
          'biome',
          'check',
          '--no-errors-on-unmatched',
          '--files-ignore-unknown=true',
          ...files.filter((f) => BIOME_FILES.test(f)),
        ],
      ],
    },
  ];
  if (scripts['verify:fast']) {
    checks.push({
      name: 'verify:fast',
      when: () => true,
      command: () => ['bun', ['run', 'verify:fast']],
    });
  }
  if (hasFile('scripts/check-secret-scan.mjs')) {
    checks.push({
      name: 'Secret scan',
      when: () => true,
      command: () => ['bun', ['scripts/check-secret-scan.mjs']],
    });
  }
  if (hasFile('scripts/check-generated.mjs')) {
    // A source pushed without its regenerated `*.generated.*` output (only the generators the push touches run), or a generated file
    // edited by hand.
    checks.push({
      name: 'Generated files',
      when: (files) => relevantGenerators(files).length > 0 || editedByHand(files).length > 0,
      command: (files) => ['node', ['scripts/check-generated.mjs', ...files]],
    });
  }
  if (hasFile('scripts/check-test-targets.mjs')) {
    // Each crate's integration tests are one binary (`tests/main.rs`, autotests = false): a test file no `mod` declares would
    // never run, silently. Seconds, no build.
    checks.push({
      name: 'Test targets (one test binary per crate)',
      when: (files) => files.some(touchesTestTargets),
      command: () => ['node', ['scripts/check-test-targets.mjs']],
    });
  }
  if (hasFile('compiler/crates/native/scripts/compile-apps.sh')) {
    // The example apps and an app of every BloomUI and BloomSocial module, generated and their Kotlin compiled, when the push
    // changes what reaches an Android build: `bloom check --platform android` runs no kotlinc, and CI validates pull requests
    // and main, not a push to `bloom`. It finds the toolchain where the tools install it and fails where there is none: it never
    // passes having compiled nothing (compile-apps.sh's header).
    checks.push({
      name: 'Android apps compile (kotlinc)',
      // It may first wait up to 45 minutes for the machine's one Android compile lock (ANDROID_CHECK_LOCK_WAIT).
      timeoutMs: 75 * MINUTE,
      when: (files) => files.some(reachesAndroid),
      command: () => ['bash', ['compiler/crates/native/scripts/compile-apps.sh', '--hook']],
    });
  }
  if (hasFile('Cargo.toml') && hasFile('compiler/crates/lang/tests/tsc/check-stdlib.sh')) {
    // The tests of the crates the push touches, and the standard library's emitted TS through tsc when the compiler or the standard
    // library changed (it reads what `bloom_lang`'s stdlib test writes, so it runs after them). The suites the push cannot reach are CI's.
    checks.push({
      name: 'Rust tests (touched crates)',
      timeoutMs: 45 * MINUTE,
      when: (files) => touchedCrates(files).length > 0,
      commands: (files) => {
        const crates = touchedCrates(files);
        const commands = [
          ['cargo', ['test', '--locked', '-q', ...crates.flatMap((c) => ['-p', c])]],
        ];
        if (crates.includes('bloom_lang'))
          commands.push(['bash', ['compiler/crates/lang/tests/tsc/check-stdlib.sh']]);
        return commands;
      },
    });
  }
  if (hasFile('compiler/package.json')) {
    // CI's Rust lint exactly (`validate.yml`: `bun run lint:rust`, cargo fmt and clippy with -D warnings over the whole
    // workspace and every target): a push that touches Rust or the lockfile runs the same command, so a clippy error is caught here and
    // not by a red Validate Bloom after it reached `bloom` (the tests above build without clippy's lints).
    checks.push({
      name: 'Rust lint (lint:rust, as CI)',
      timeoutMs: 30 * MINUTE,
      env: rustfmtEnv(hasFile),
      when: (files) => files.some((f) => /\.rs$|(^|\/)Cargo\.(toml|lock)$/.test(f)),
      command: () => ['bun', ['run', 'lint:rust']],
    });
  }
  if (hasFile('runtime/web/jest.config.js')) {
    // The DOM runtime's tests that import what the push changes.
    checks.push({
      name: 'DOM runtime tests (related)',
      when: (files) => runtimeSources(files).length > 0,
      command: (files) => [
        'node_modules/.bin/jest',
        [
          '--config',
          'runtime/web/jest.config.js',
          '--passWithNoTests',
          '--findRelatedTests',
          ...runtimeSources(files),
        ],
      ],
    });
  }
  const only = (re) => (files) => files.filter((f) => re.test(f));
  // Other languages: each runs only when its files changed and its tool is installed.
  checks.push(
    {
      name: 'gofmt (changed files)',
      when: (files) => only(/\.go$/)(files).length > 0,
      command: (files) => ['gofmt', ['-l', ...only(/\.go$/)(files)]],
      failOnOutput: true,
    },
    {
      name: 'cargo fmt',
      timeoutMs: 5 * MINUTE,
      env: rustfmtEnv(hasFile),
      when: (files) => only(/\.rs$/)(files).length > 0,
      commands: (files) =>
        cargoManifests(files).map((m) => [
          'cargo',
          ['fmt', '--all', '--check', '--manifest-path', m],
        ]),
    },
    {
      name: 'terraform fmt',
      when: (files) => only(/\.tf$/)(files).length > 0,
      command: () => ['terraform', ['fmt', '-check', '-recursive']],
    },
  );
  if (hasFile('ruff.toml') || hasFile('pyproject.toml')) {
    checks.push({
      name: 'ruff (changed files)',
      when: (files) => only(/\.py$/)(files).length > 0,
      command: (files) => ['ruff', ['check', ...only(/\.py$/)(files)]],
    });
  }
  // The checks that take minutes (a longer timeout than the default: kotlinc, the crates' tests, clippy) run last, so a push that a
  // second's check fails (a formatter, the test targets) fails in seconds instead of after half an hour of compiling. Each group
  // keeps its order.
  const slow = (check) => (check.timeoutMs ?? DEFAULT_TIMEOUT_MS) > DEFAULT_TIMEOUT_MS;
  return [...checks.filter((check) => !slow(check)), ...checks.filter(slow)];
}

/** `[{ localSha, remoteSha }]` for the branches this push updates. */
export function pushedRefs(stdin) {
  const out = [];
  for (const line of stdin.split('\n')) {
    const [localRef, localSha, , remoteSha] = line.trim().split(/\s+/);
    // `git push origin HEAD` hands the hook `HEAD`, not `refs/heads/<name>`.
    const isBranch = localRef === 'HEAD' || localRef?.startsWith('refs/heads/');
    if (!isBranch || !localSha || ZERO.test(localSha)) continue;
    out.push({ localSha, remoteSha: remoteSha ?? '0' });
  }
  return out;
}

/**
 * Where the files a push brings are counted from: the branch's last pushed commit when the push only adds to it, else (a new branch, or
 * one rewritten by a rebase onto a newer main, as `scripts/ship.sh` does) where it leaves main. Counted from a rewritten branch's old
 * commit, a rebase over hours of main brought every file main changed since: the push of four iOS commits ran every generator and timed
 * out (2026-12-17).
 */
export function baseFor({ localSha, remoteSha }, run = git) {
  const known =
    Boolean(remoteSha) && !ZERO.test(remoteSha) && run('cat-file', '-e', remoteSha).status === 0;
  if (known && run('merge-base', '--is-ancestor', remoteSha, localSha).status === 0)
    return remoteSha;
  const refs = ['origin/HEAD', 'origin/main', 'origin/master'];
  for (const ref of refs) {
    const mb = run('merge-base', localSha, ref);
    if (mb.status === 0 && mb.stdout.trim()) return mb.stdout.trim();
  }
  return known ? remoteSha : null;
}

function changedFiles(base, head) {
  const r = git('diff', '--name-only', '--diff-filter=ACMR', base, head);
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : null;
}

async function main() {
  const args = process.argv.slice(2);
  if (process.env.OXY_SKIP_PRE_PUSH === '1' || process.env.CI) return 0;

  const head = git('rev-parse', 'HEAD').stdout.trim();
  let refs;
  if (args.includes('--all')) {
    refs = [{ localSha: head, remoteSha: '0' }];
  } else {
    let stdin = '';
    try {
      stdin = readFileSync(0, 'utf8');
    } catch {}
    refs = pushedRefs(stdin);
  }
  if (refs.length === 0) return 0;

  const files = new Set();
  for (const ref of refs) {
    // The checks read the working tree, so they only speak for the commit that
    // is checked out. Pushing another branch from here is not checked.
    if (ref.localSha !== head) {
      console.warn('pre-push: not checking a branch that is not checked out.');
      continue;
    }
    const base = baseFor(ref);
    if (!base) {
      console.warn('pre-push: no base to compare with (fetch origin); skipping.');
      continue;
    }
    for (const f of changedFiles(base, ref.localSha) ?? []) files.add(f);
  }
  if (files.size === 0) return 0;

  const list = [...files];
  const failed = [];
  for (const check of buildChecks(packageScripts())) {
    if (!check.when(list)) continue;
    // A check is one command, or several when it runs once per project (cargo manifests).
    const commands = check.commands ? check.commands(list) : [check.command(list)];
    if (commands.length === 0) {
      console.warn(`pre-push: ${check.name}: no project found for the changed files; skipped.`);
      continue;
    }
    for (const [cmd, cmdArgs] of commands) {
      const started = Date.now();
      const result = await runStep(cmd, cmdArgs, { timeoutMs: check.timeoutMs, env: check.env });
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const { outcome, why } = verdict(result, check);
      if (outcome === 'skip') {
        console.warn(`pre-push: ${check.name}: ${cmd} ${why}; skipped.`);
      } else if (outcome === 'ok') {
        console.log(`  ok   ${check.name} (${seconds}s)`);
      } else {
        failed.push(check.name);
        console.error(`  FAIL ${check.name} (${seconds}s): ${why}`);
        console.error(`${result.stdout}${result.stderr}`.trim().split('\n').slice(-25).join('\n'));
      }
    }
  }

  if (failed.length > 0) {
    console.error(
      `\npre-push: ${failed.length} check(s) failed, nothing was pushed: ${failed.join(', ')}.\n` +
        'Fix them, or push anyway once with OXY_SKIP_PRE_PUSH=1 git push (CI runs them all again).',
    );
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  // The checks run in their own process groups, which a Ctrl-C does not reach: stop them with the hook.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      for (const pid of running) {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch {}
      }
      process.exit(1);
    });
  }
  process.exit(await main());
}
