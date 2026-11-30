#!/usr/bin/env node
/**
 * Decides which of Validate Bloom's SCOPED jobs a PULL REQUEST run must run. It
 * is never consulted on `merge_group`, `push` or `workflow_dispatch`: those
 * always run the complete suite (the `scope` job is skipped there, so its
 * outputs are empty, and empty means everything).
 *
 * WHAT IS SCOPED, AND WHY EACH SKIP IS SAFE
 *
 *   jest      the five `Tests (n/5)` shards: Jest over `src/`. Its tests read
 *             `src/`, `docs/` and the root README/AGENTS, `packages/bloom-lens`,
 *             `packages/bloom-data`, `templates/`, `.storybook/` and the root
 *             config. None of them reads the language packages or `changes/`
 *             (grep of src/__tests__ for `bloom-language`, 2026-11-30; and
 *             jest.config.ts ignores `<rootDir>/packages/`).
 *   variants  the `Android (legacy|default|predictive)` matrix. `legacy` and
 *             `predictive` compile and unit-test `android/` against
 *             node_modules (scripts/native-check/{legacy,app}); only `default`
 *             also builds the language's Kotlin (stdlib-native, crates/native).
 *             So `default` always runs, and the other two are dropped only
 *             when no changed path can reach `android/`, `scripts/native-check`
 *             or node_modules.
 *
 * THE RULE: FAIL TOWARD RUNNING
 *
 * A job is skipped only when EVERY changed path is on an explicit allowlist of
 * paths known not to reach it. Anything else (a root file, `bun.lock`,
 * `.github/**`, `src/**`, `android/**`, an unknown path) runs it. If git cannot
 * answer, or the diff is empty, everything runs. Exit code is always 0, so a
 * bug here costs a slower pull request, never a skipped suite.
 *
 * Usage: node scripts/ci-scope.mjs [--base <rev>] [--head <rev>]
 *   default: the pull request merge commit, HEAD^1..HEAD (needs fetch-depth 2).
 * Writes `jest=true|false` and `variants=<json array>` to $GITHUB_OUTPUT.
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ALL_VARIANTS = ['legacy', 'default', 'predictive'];

// The language toolchain and its editor grammars: separate workspaces that
// nothing in the root Jest run or the Android host builds imports.
const LANGUAGE_PATHS = [
  'packages/bloom-language/',
  'packages/bloom-language-compiler/',
  'packages/bloom-language-codemod/',
  'packages/bloom-vscode/',
  'packages/tree-sitter-bloom/',
  'packages/bloom-tmlanguage/',
  'packages/highlightjs-bloom/',
  'packages/prism-bloom/',
  // Release-note fragments are read by the Build job's changelog check only.
  'changes/',
];

// What Jest never reads (the language paths) ...
const jestIrrelevant = (file) => LANGUAGE_PATHS.some((prefix) => file.startsWith(prefix));

// ... and what the host Android builds never read: the language paths, plus
// prose (`docs/**`, a root-level `*.md`), which no Gradle task opens.
const hostAndroidIrrelevant = (file) =>
  jestIrrelevant(file) || file.startsWith('docs/') || (!file.includes('/') && file.endsWith('.md'));

/** Pure decision from the changed paths; `null` means "could not tell". */
export function decide(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return { jest: true, variants: [...ALL_VARIANTS] };
  }
  return {
    jest: !files.every(jestIrrelevant),
    variants: files.every(hostAndroidIrrelevant) ? ['default'] : [...ALL_VARIANTS],
  };
}

function changedFiles(base, head) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, head], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    return out.split('\0').filter(Boolean);
  } catch (error) {
    console.log(`could not read the diff (${error.message.split('\n')[0]}); everything runs`);
    return null;
  }
}

function main(argv) {
  const arg = (name, fallback) => {
    const at = argv.indexOf(name);
    return at === -1 ? fallback : argv[at + 1];
  };
  const files = changedFiles(arg('--base', 'HEAD^1'), arg('--head', 'HEAD'));
  const decision = decide(files);
  const lines = [`jest=${decision.jest}`, `variants=${JSON.stringify(decision.variants)}`];
  console.log(`${files ? files.length : '?'} changed path(s): ${lines.join(' ')}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2));
