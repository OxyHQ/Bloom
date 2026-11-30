#!/usr/bin/env node

/** Fixtures for decide() in scripts/rerun-orphaned-merge-group.mjs. */

import assert from 'node:assert/strict';
import { decide, groupPr, MAX_AGE_MS } from './rerun-orphaned-merge-group.mjs';

const NOW = Date.parse('2026-11-30T16:00:00Z');
const SHA = 'a'.repeat(40);
const branch = (pr) => `gh-readonly-queue/main/pr-${pr}-${'b'.repeat(40)}`;
const run = (over = {}) => ({
  id: 100,
  event: 'merge_group',
  status: 'completed',
  conclusion: 'cancelled',
  run_attempt: 1,
  head_branch: branch(2407),
  head_sha: SHA,
  created_at: '2026-11-30T15:00:00Z',
  ...over,
});
const entry = (over = {}) => ({ number: 2407, headSha: SHA, state: 'AWAITING_CHECKS', ...over });
const ids = (runs, queue) => decide({ now: NOW, runs, queue });

assert.equal(groupPr(branch(2407)), 2407);
assert.equal(groupPr(`refs/heads/${branch(5)}`), 5);
assert.equal(groupPr('feature/x'), undefined);

// cancelled attempt 1 of a live entry: re-run
assert.deepEqual(ids([run()], [entry()]), [100]);
assert.deepEqual(ids([run()], [entry({ state: 'QUEUED' })]), [100]);
// attempt 2 cancelled: never again (no loop)
assert.deepEqual(ids([run({ run_attempt: 2 })], [entry()]), []);
// a failure is a real result
assert.deepEqual(ids([run({ conclusion: 'failure' })], [entry()]), []);
assert.deepEqual(ids([run({ conclusion: 'success' })], [entry()]), []);
// still running
assert.deepEqual(ids([run({ status: 'in_progress', conclusion: null })], [entry()]), []);
// other events
assert.deepEqual(ids([run({ event: 'pull_request' })], [entry()]), []);
assert.deepEqual(ids([run({ event: 'push' })], [entry()]), []);
// the entry left the queue, or is another pull request, or is not waiting on checks
assert.deepEqual(ids([run()], []), []);
assert.deepEqual(ids([run()], [entry({ number: 1 })]), []);
assert.deepEqual(ids([run()], [entry({ state: 'MERGEABLE' })]), []);
assert.deepEqual(ids([run()], [entry({ state: 'LOCKED' })]), []);
// the queue rebuilt the group: the entry's head commit is not this run's
assert.deepEqual(ids([run()], [entry({ headSha: 'c'.repeat(40) })]), []);
// superseded by a newer run of the same group branch (concurrency or a re-trigger)
assert.deepEqual(
  ids([run(), run({ id: 101, conclusion: null, status: 'in_progress' })], [entry()]),
  [],
);
// a newer run of ANOTHER group does not hide this one
assert.deepEqual(ids([run(), run({ id: 101, head_branch: branch(2411) })], [entry()]), [100]);
// too old to be a live entry's run
assert.deepEqual(
  ids([run({ created_at: new Date(NOW - MAX_AGE_MS - 1000).toISOString() })], [entry()]),
  [],
);
// a branch that names no pull request
assert.deepEqual(ids([run({ head_branch: 'main' })], [entry()]), []);
// two orphans, only the live one
assert.deepEqual(
  ids(
    [run(), run({ id: 200, head_branch: branch(2411), head_sha: 'd'.repeat(40) })],
    [entry(), entry({ number: 2411, headSha: 'e'.repeat(40) })],
  ),
  [100],
);

console.log('rerun-orphaned-merge-group: all fixtures pass');
