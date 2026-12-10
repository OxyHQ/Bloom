#!/usr/bin/env node

/**
 * Fails when a committed `*.generated.*` file differs from what its generator writes from the
 * sources beside it, so a source change cannot be pushed without its regenerated output (the DOM's
 * embedded stylesheet once lacked the forms, table and Fill rules, and the bottom sheet's keyboard
 * padding, for a day while their CSS was on the branch).
 *
 * Each generator runs with its own `--check`, which writes nothing. With file arguments (the
 * pre-push hook passes the files a push changes) only the generators whose inputs or outputs those
 * files touch run; with `--all` (CI) every one does.
 *
 * Usage: node scripts/check-generated.mjs --all | <changed file>...
 */

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The generators with a `--check`, where each runs, and the paths that make it relevant. */
export const GENERATORS = [
  {
    name: 'DOM stylesheet (runtime/web generate:dom)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/dom/generate.ts', '--check']],
    touches:
      /^(runtime\/(web\/(src\/.*\.(css|ts)$|scripts\/dom\/)|theme-engine\/)|compiler\/spec\/|runtime\/android\/.*GlassTokens\.generated\.kt$|runtime\/ios\/.*GlassTokens\.generated\.swift$)/,
  },
  {
    name: 'Compiler spec tables (compiler generate-spec)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-spec.mjs', '--check']],
    touches:
      /^compiler\/(spec\/|scripts\/(generate-spec|token-sets)\.mjs$|crates\/compiler\/src\/.*\.generated\.rs$)/,
  },
  {
    name: 'Swift token names (compiler generate-swift-tokens)',
    cwd: 'compiler',
    command: ['node', ['scripts/generate-swift-tokens.mjs', '--check']],
    touches:
      /^compiler\/(spec\/|scripts\/(generate-swift-tokens|token-sets)\.mjs$)|swift_tokens\.generated\.rs$/,
  },
  {
    name: 'Agent avatar catalog (runtime/web avatars/catalog)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/avatars/catalog.ts', '--check']],
    touches: /^runtime\/(web\/(scripts\/avatars\/|src\/agent-avatar)|assets\/avatar)/,
  },
  {
    name: 'Shape tables (runtime/web shapes/bake)',
    cwd: 'runtime/web',
    command: ['bun', ['scripts/shapes/bake.ts', '--check']],
    touches: /^runtime\/web\/scripts\/shapes\/|ShapeTables\.generated\./,
  },
  {
    name: 'TextMate grammar (tools/tmlanguage generate)',
    cwd: 'tools/tmlanguage',
    command: ['node', ['scripts/generate.mjs', '--check']],
    touches: /^(tools\/tmlanguage\/|compiler\/spec\/)/,
  },
];

/** The generators a set of changed files makes relevant. */
export function relevantGenerators(files, generators = GENERATORS) {
  return generators.filter((g) => files.some((f) => g.touches.test(f)));
}

function main(argv) {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  const chosen = argv.includes('--all') ? GENERATORS : relevantGenerators(argv);
  let failed = 0;
  for (const g of chosen) {
    const [cmd, args] = g.command;
    const run = spawnSync(cmd, args, { cwd: resolve(root, g.cwd), encoding: 'utf8' });
    if (run.status === 0) {
      console.log(`  ok   ${g.name}`);
    } else {
      failed++;
      console.error(`  FAIL ${g.name}\n${run.error?.message ?? ''}${run.stdout}${run.stderr}`);
    }
  }
  if (failed) {
    console.error(
      'A generated file differs from what its sources generate: run its generator (without --check) and commit the output with the source.',
    );
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
