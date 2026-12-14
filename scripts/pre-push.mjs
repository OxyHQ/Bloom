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
 * Bloom's own: the generated files the push touches, the Android apps' kotlinc,
 * the tests of the Cargo crates it touches (with the standard library's tsc), and
 * the DOM runtime's Jest tests related to what it changes.
 *
 * It FAILS CLOSED only when a check fails. A missing tool, an unreachable base or
 * an unexpected error lets the push through with a warning.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
  if (hasFile('compiler/crates/native/scripts/compile-apps.sh')) {
    // The example apps and an app of every BloomUI and BloomSocial module, generated and their Kotlin compiled, when the push
    // changes what reaches an Android build: `bloom check --platform android` runs no kotlinc, and CI validates pull requests
    // and main, not a push to `bloom`. Skipped with a warning where the Android toolchain is not installed.
    checks.push({
      name: 'Android apps compile (kotlinc)',
      when: (files) => files.some(reachesAndroid),
      command: () => ['bash', ['compiler/crates/native/scripts/compile-apps.sh', '--hook']],
    });
  }
  if (hasFile('Cargo.toml') && hasFile('compiler/crates/lang/tests/tsc/check-stdlib.sh')) {
    // The tests of the crates the push touches, and the standard library's emitted TS through tsc when the compiler or the standard
    // library changed (it reads what `bloom_lang`'s stdlib test writes, so it runs after them). The suites the push cannot reach are CI's.
    checks.push({
      name: 'Rust tests (touched crates)',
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
  return checks;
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

function baseFor({ localSha, remoteSha }) {
  if (remoteSha && !ZERO.test(remoteSha) && git('cat-file', '-e', remoteSha).status === 0) {
    return remoteSha;
  }
  const refs = ['origin/HEAD', 'origin/main', 'origin/master'];
  for (const ref of refs) {
    const mb = git('merge-base', localSha, ref);
    if (mb.status === 0 && mb.stdout.trim()) return mb.stdout.trim();
  }
  return null;
}

function changedFiles(base, head) {
  const r = git('diff', '--name-only', '--diff-filter=ACMR', base, head);
  return r.status === 0 ? r.stdout.split('\n').filter(Boolean) : null;
}

function main() {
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
      const result = run(cmd, cmdArgs);
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      if (result.error) {
        console.warn(`pre-push: ${check.name}: cannot run ${cmd} (${result.error.code}); skipped.`);
        continue;
      }
      if (result.status === 0 && check.failOnOutput && result.stdout.trim()) {
        failed.push(check.name);
        console.error(
          `  FAIL ${check.name} (${seconds}s): not formatted:\n${result.stdout.trim()}`,
        );
      } else if (result.status === 0) {
        console.log(`  ok   ${check.name} (${seconds}s)`);
      } else if (
        /could not determine executable|not found|ENOENT/i.test(result.stderr) &&
        result.status !== 1
      ) {
        console.warn(
          `pre-push: ${check.name}: tool not installed here; skipped (run bun install).`,
        );
      } else {
        failed.push(check.name);
        console.error(`  FAIL ${check.name} (${seconds}s)`);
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

if (import.meta.main) process.exit(main());
