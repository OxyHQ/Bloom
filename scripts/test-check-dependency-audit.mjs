#!/usr/bin/env node

/**
 * Fixture tests for `check-dependency-audit.mjs`. Every payload is built from the
 * REAL acknowledgement lists, so the cases keep covering the entry added next
 * month; the live audit on a healthy tree only ever exercises the passing path.
 * The last case runs the script itself on a saved payload, as CI does.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ACKNOWLEDGED_CRITICAL,
  ACKNOWLEDGED_PACKAGES,
  checkDependencyAudit,
} from './check-dependency-audit.mjs';

const advisory = (id, severity, title = `${id} title`) => ({
  id: 1,
  url: `https://github.com/advisories/${id}`,
  title,
  severity,
  vulnerable_versions: '<9.9.9',
});

/** One high per acknowledged package, one entry per named critical, plus noise. */
function healthyPayload() {
  const payload = {};
  for (const entry of ACKNOWLEDGED_PACKAGES) {
    payload[entry.package] = [
      advisory(`GHSA-high-${entry.package}`, 'high'),
      advisory('GHSA-mod', 'moderate'),
    ];
  }
  for (const entry of ACKNOWLEDGED_CRITICAL) {
    payload[entry.package] = [
      ...(payload[entry.package] ?? []),
      advisory(entry.advisory, 'critical'),
    ];
  }
  payload['some-low-package'] = [advisory('GHSA-low', 'low')];
  return payload;
}

test('the real lists pass their own healthy payload', () => {
  assert.deepEqual(checkDependencyAudit(healthyPayload()).problems, []);
});

test('every acknowledgement states its path and its reason', () => {
  for (const entry of ACKNOWLEDGED_PACKAGES) {
    assert.ok(entry.reachedBy.trim(), entry.package);
    assert.ok(entry.reason.trim(), entry.package);
  }
  const { problems } = checkDependencyAudit(healthyPayload(), {
    packages: [...ACKNOWLEDGED_PACKAGES.slice(1), { ...ACKNOWLEDGED_PACKAGES[0], reason: ' ' }],
  });
  assert.match(problems.join('\n'), /has no reason or path/);
});

test('a high advisory in a package nobody acknowledged fails', () => {
  const payload = {
    ...healthyPayload(),
    'new-dependency': [advisory('GHSA-new', 'high', 'Prototype pollution')],
  };
  const { problems } = checkDependencyAudit(payload);
  assert.equal(problems.length, 1);
  assert.match(
    problems[0],
    /new-dependency carries a high advisory nobody has acknowledged: GHSA-new/,
  );
});

test('a critical fails even inside an acknowledged package', () => {
  const acknowledged = ACKNOWLEDGED_PACKAGES[0].package;
  const payload = healthyPayload();
  payload[acknowledged].push(advisory('GHSA-crit', 'critical'));
  const { problems } = checkDependencyAudit(payload);
  assert.equal(problems.length, 1);
  assert.match(problems[0], new RegExp(`${acknowledged} GHSA-crit is CRITICAL`));
});

test('a critical named individually passes, and fails once it is gone', () => {
  const packages = ACKNOWLEDGED_PACKAGES;
  const criticals = [
    { package: packages[0].package, advisory: 'GHSA-named', reason: 'Not reachable: test' },
  ];
  const payload = healthyPayload();
  payload[packages[0].package].push(advisory('GHSA-named', 'critical'));
  assert.deepEqual(checkDependencyAudit(payload, { packages, criticals }).problems, []);
  const fixed = healthyPayload();
  assert.match(
    checkDependencyAudit(fixed, { packages, criticals }).problems.join('\n'),
    /ACKNOWLEDGED_CRITICAL still names .* GHSA-named/,
  );
});

test('an acknowledged package with no high advisory left is stale', () => {
  const payload = healthyPayload();
  const fixed = ACKNOWLEDGED_PACKAGES.at(-1).package;
  payload[fixed] = [advisory('GHSA-mod', 'moderate')];
  const { problems } = checkDependencyAudit(payload);
  assert.equal(problems.length, 1);
  assert.match(problems[0], new RegExp(`still excuses ${fixed.replace('/', '\\/')}`));
});

test('an audit that returned nothing is red, not green (the positive control)', () => {
  const { problems } = checkDependencyAudit({});
  assert.equal(problems.length, ACKNOWLEDGED_PACKAGES.length + ACKNOWLEDGED_CRITICAL.length);
  assert.ok(problems.every((problem) => /still (excuses|names)/.test(problem)));
});

test('a payload that is not an object of arrays fails', () => {
  assert.match(checkDependencyAudit([]).problems[0], /not an object/);
  assert.match(checkDependencyAudit(null).problems[0], /not an object/);
  assert.match(
    checkDependencyAudit({ ...healthyPayload(), odd: 'x' }).problems.join('\n'),
    /odd as something other/,
  );
});

test('moderate and low advisories are counted, never gated', () => {
  const payload = {
    ...healthyPayload(),
    'only-moderate': [advisory('GHSA-m', 'moderate'), advisory('GHSA-l', 'low')],
  };
  const { problems, counts } = checkDependencyAudit(payload);
  assert.deepEqual(problems, []);
  assert.ok(counts.moderate >= 1 && counts.low >= 2);
});

test('the script exits 1 on a finding and 0 on a healthy payload', () => {
  const script = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    'check-dependency-audit.mjs',
  );
  const dir = mkdtempSync(path.join(tmpdir(), 'bloom-audit-'));
  try {
    const run = (payload) => {
      const input = path.join(dir, 'audit.json');
      writeFileSync(input, JSON.stringify(payload));
      return spawnSync(process.execPath, [script], {
        env: { ...process.env, DEPENDENCY_AUDIT_INPUT: input },
        encoding: 'utf8',
      });
    };
    const healthy = run(healthyPayload());
    assert.equal(healthy.status, 0, healthy.stderr);
    assert.match(healthy.stdout, /Dependency audit passed/);
    const bad = run({
      ...healthyPayload(),
      handlebars: [advisory('GHSA-p8wg-vrv2-v86f', 'critical')],
    });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /handlebars GHSA-p8wg-vrv2-v86f is CRITICAL/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
