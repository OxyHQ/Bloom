#!/usr/bin/env node
/**
 * Points this clone's hooks at the committed `scripts/git-hooks/` directory (the
 * pre-commit guard and the pre-push checks). Runs from the
 * root `prepare` script, so `bun install` is all anyone does once.
 *
 * It does nothing, and never fails, where hooks make no sense: CI, a Docker
 * build or a tarball (no `.git`), or a clone whose owner already chose another
 * `core.hooksPath`.
 */

import { spawnSync } from 'node:child_process';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const HOOKS = 'scripts/git-hooks';

function main() {
  if (process.env.CI || process.env.OXY_SKIP_HOOKS_INSTALL === '1') return;
  if (git('rev-parse', '--git-dir').status !== 0) return;

  const current = git('config', '--get', 'core.hooksPath').stdout.trim();
  if (current === HOOKS || current.endsWith(`/${HOOKS}`)) return;
  // `.githooks/` held the pre-push hook before it moved beside the pre-commit guard.
  if (current !== '' && current !== '.githooks') {
    console.warn(`hooks: core.hooksPath is already "${current}"; leaving it alone.`);
    return;
  }
  git('config', 'core.hooksPath', HOOKS);
  console.log('hooks: pre-push checks enabled (OXY_SKIP_PRE_PUSH=1 skips one push).');
}

try {
  main();
} catch {
  // Never fail an install over a hook.
}
