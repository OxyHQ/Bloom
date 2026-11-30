#!/usr/bin/env node

/**
 * Re-runs a merge-queue entry's CI run that ended `cancelled` on attempt 1 and
 * that nothing else will ever finish.
 *
 * Why it happens (2026-11-30, oxy#2407, #2423; Bloom#1221, #1226, #1229, #1240): the Seldon router's watchdog
 * force-cancels a merge-group run whose job sat queued on an unhealthy pool.
 * A force-cancel skips every `if: always()` job, so `CI complete` never
 * reports; the entry keeps waiting for a check that cannot arrive, stays
 * AWAITING_CHECKS and blocks every entry behind it. The router waits for the
 * entry to leave the queue before it re-queues, and it never does. This script
 * is the repository-side safety net: `gh run rerun` (attempt 2 runs hosted).
 *
 * decide() is pure (see scripts/test-rerun-orphaned-merge-group.mjs). It
 * returns the run ids to re-run, and only for a run that is
 *   - a `merge_group` run, completed, `cancelled`, on attempt 1 (a `failure` is
 *     a real result and attempt 2 is never touched, so it cannot loop);
 *   - younger than MAX_AGE_MS;
 *   - the newest run of its group branch (a newer run means the queue or a
 *     human already replaced it);
 *   - still the live entry of the queue: same pull request and the entry's head
 *     commit is the run's commit (a rebuilt group has a new commit).
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const MAX_AGE_MS = 6 * 3_600_000;
const LIVE_STATES = new Set(['AWAITING_CHECKS', 'QUEUED']);
const GROUP = /^gh-readonly-queue\/[^/]+(?:\/.+)?\/pr-(\d+)-[0-9a-f]{7,40}$/;

/** The pull request a merge-group branch names, or undefined. */
export function groupPr(headBranch) {
  const match = GROUP.exec(String(headBranch ?? '').replace(/^refs\/heads\//, ''));
  return match ? Number(match[1]) : undefined;
}

/**
 * @param {{ now: number,
 *           runs: { id: number, event: string, status: string, conclusion: string|null,
 *                   run_attempt: number, head_branch: string, head_sha: string,
 *                   created_at: string }[],
 *           queue: { number: number, headSha: string, state: string }[] }} input
 * @returns {number[]} run ids to re-run
 */
export function decide({ now, runs, queue }) {
  const newestByBranch = new Map();
  for (const run of runs) {
    const seen = newestByBranch.get(run.head_branch);
    if (seen === undefined || run.id > seen) newestByBranch.set(run.head_branch, run.id);
  }
  const out = [];
  for (const run of runs) {
    if (run.event !== 'merge_group') continue;
    if (run.status !== 'completed' || run.conclusion !== 'cancelled') continue;
    if (run.run_attempt !== 1) continue;
    if (now - Date.parse(run.created_at) > MAX_AGE_MS) continue;
    if (newestByBranch.get(run.head_branch) !== run.id) continue;
    const pr = groupPr(run.head_branch);
    if (pr === undefined) continue;
    const entry = queue.find((e) => e.number === pr);
    if (!entry || !LIVE_STATES.has(entry.state) || entry.headSha !== run.head_sha) continue;
    out.push(run.id);
  }
  return out;
}

// ── The CLI: reads GitHub with `gh` (GH_TOKEN), re-runs what decide() picks ──

function gh(args) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return execFileSync('gh', args, { encoding: 'utf8' });
    } catch (error) {
      if (attempt >= 3) throw error;
      execFileSync('sleep', [String(attempt * 10)]);
    }
  }
}

function main() {
  const repo = process.argv[2]; // owner/name
  const workflow = 'validate.yml';
  const base = 'main';
  if (!repo) throw new Error('usage: rerun-orphaned-merge-group.mjs <owner/repo>');
  const [owner, name] = repo.split('/');
  const runs = JSON.parse(
    gh(['api', `repos/${repo}/actions/workflows/${workflow}/runs?event=merge_group&per_page=50`]),
  ).workflow_runs;
  const query =
    'query($o:String!,$r:String!,$b:String!){repository(owner:$o,name:$r){mergeQueue(branch:$b){entries(first:100){nodes{state headCommit{oid} pullRequest{number}}}}}}';
  const data = JSON.parse(
    gh([
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `o=${owner}`,
      '-f',
      `r=${name}`,
      '-f',
      `b=${base}`,
    ]),
  );
  const nodes = data.data?.repository?.mergeQueue?.entries?.nodes ?? [];
  const queue = nodes.map((n) => ({
    number: n.pullRequest?.number,
    headSha: n.headCommit?.oid,
    state: n.state,
  }));
  const ids = decide({ now: Date.now(), runs, queue });
  console.log(
    `merge_group runs read: ${runs.length}; queue entries: ${queue.length}; to re-run: ${ids.join(', ') || 'none'}`,
  );
  for (const id of ids) {
    // Re-read: another sweep may have re-run it since the list was taken.
    const fresh = JSON.parse(gh(['api', `repos/${repo}/actions/runs/${id}`]));
    if (fresh.run_attempt !== 1 || fresh.conclusion !== 'cancelled') {
      console.log(`run ${id}: attempt ${fresh.run_attempt}, ${fresh.conclusion}; skipped`);
      continue;
    }
    gh(['run', 'rerun', String(id), '-R', repo]);
    console.log(`::notice::re-ran orphaned merge-group run ${id} (${fresh.head_branch})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}
