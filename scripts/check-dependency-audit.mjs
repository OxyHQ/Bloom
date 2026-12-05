#!/usr/bin/env node

/**
 * Fails CI when a dependency carries a high or critical advisory that nobody has
 * looked at. Modelled on oxy's `scripts/check-dependency-audit.mjs`.
 *
 * Bloom had no audit gate: on 2026-12-01 `bun audit` reported 4 criticals
 * (cross-spawn, handlebars twice, shell-quote) and 51 highs, and nothing failed.
 * A hard fail on every high is not the fix: what remains after the criticals were
 * patched (#1307, #1309) is 50 highs in 8 packages, all transitive through Expo's
 * CLI, Metro, Babel, Storybook, Jest and napi-rs, whose floors are not set here.
 * A gate red on arrival gets disabled. So, as in oxy, a ratchet:
 *
 *   1. A high or critical advisory in a package not in ACKNOWLEDGED_PACKAGES
 *      fails: a dependency added or widened bringing a known advisory with it.
 *   2. A CRITICAL fails unless named individually in ACKNOWLEDGED_CRITICAL, even
 *      in an acknowledged package. A package entry never absorbs a critical.
 *   3. An acknowledged package with no live high or critical advisory fails, and
 *      so does an acknowledged critical the audit no longer reports. The lists
 *      only shrink, so an entry cannot outlive what it excused. With a non-empty
 *      list this is also the positive control: an audit that returned nothing
 *      turns every entry stale, and the run red.
 *
 * The residue, named: a NEW high in an ALREADY acknowledged package does not
 * fail. Criticals are exempt from that. Moderate and low are counted, not gated.
 *
 * `bun audit --json` exits 1 whenever any advisory exists, so its exit code is not
 * the verdict; only whether stdout parsed as JSON is. It reads bun.lock and the
 * workspace manifests, not node_modules.
 *
 * Usage: node scripts/check-dependency-audit.mjs
 *   DEPENDENCY_AUDIT_INPUT=<file> reads a saved `bun audit --json` payload instead.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GATED = new Set(['high', 'critical']);

/** Where every entry below is reached from (bun.lock, 2026-12-01). */
const TOOLING =
  'Dev, build and test tooling only: no published package of this repository ' +
  '(@oxy.so/bloom, the language packages, bloom-text, bloom-editor, bloom-data) ' +
  'has it in its dependency closure, and its version floor is set upstream, not here.';

/**
 * Packages whose high advisories are accepted. `reachedBy` is the install path in
 * bun.lock; `reason` says why the advisory does not reach anything this
 * repository ships, or why the fix is not available from here. An entry is the
 * record that somebody looked, so attention goes to what is NOT on the list.
 */
export const ACKNOWLEDGED_PACKAGES = [
  {
    package: '@xmldom/xmldom',
    reachedBy:
      'expo > @expo/cli > @expo/plist; expo > @expo/config-plugins > xcode > simple-plist > plist',
    reason: `${TOOLING} Parses the repository's own plist and Xcode project files during Expo prebuild.`,
  },
  {
    package: 'brace-expansion',
    reachedBy:
      'expo > @expo/fingerprint > minimatch; babel-jest > babel-plugin-istanbul > test-exclude > glob > minimatch',
    reason: `${TOOLING} Expands globs written in this repository's own config.`,
  },
  {
    package: 'browserslist',
    reachedBy:
      'react-native-builder-bob; @babel/core > @babel/helper-compilation-targets (metro, expo, storybook, jest)',
    reason: `${TOOLING} Reads the repository's own browserslist targets at build time.`,
  },
  {
    package: 'cross-spawn',
    reachedBy:
      'expo > @expo/spawn-async; react-native > @react-native/debugger-shell; react-native-builder-bob; jest > execa; foreground-child (glob)',
    reason: `${TOOLING} The advisory (GHSA-w3gc-668g-rf8f) is a command injection on Windows when a command is not a plain program name or path; the repository's own tooling spawns fixed programs, and it is pinned by an override (package.json). Acknowledged on 2026-12-05 because it surfaced after the last green run on main, not because of a dependency this change added.`,
  },
  {
    package: 'compression',
    reachedBy: 'expo > @expo/cli',
    reason: `${TOOLING} The local Expo dev server's response compression, never deployed.`,
  },
  {
    package: 'image-size',
    reachedBy:
      'react-native > @react-native/community-cli-plugin > metro; @react-native/metro-config > metro-config > metro',
    reason: `${TOOLING} Metro measures the repository's own image assets while bundling.`,
  },
  {
    package: 'js-yaml',
    reachedBy:
      '@napi-rs/cli (bloom-language-compiler); expo > @expo/cli > @expo/xcpretty; babel-jest > babel-plugin-istanbul',
    reason: `${TOOLING} Loads the repository's own YAML config.`,
  },
  {
    package: 'node-forge',
    reachedBy: 'expo > @expo/cli',
    reason: `${TOOLING} The Expo CLI's local development certificates, never deployed.`,
  },
  {
    package: 'ws',
    reachedBy:
      'react-native; expo > @expo/cli (and @expo/ws-tunnel); jest-environment-jsdom > jsdom; storybook',
    reason: `${TOOLING} The Metro, Expo and Storybook dev servers and jsdom in tests; consumers install their own react-native.`,
  },
];

/**
 * Every accepted critical, by package and advisory id. Empty: a critical is
 * fixed, not acknowledged, unless the fix truly is not available from here.
 */
export const ACKNOWLEDGED_CRITICAL = [];

/** `{ package, advisory, severity, title }` for each advisory at high or above. */
export function gatedAdvisories(payload) {
  const gated = [];
  const counts = {};
  const problems = [];
  for (const [name, advisories] of Object.entries(payload)) {
    if (!Array.isArray(advisories)) {
      problems.push(`The audit lists ${name} as something other than an array.`);
      continue;
    }
    for (const advisory of advisories) {
      const severity = typeof advisory?.severity === 'string' ? advisory.severity : 'unknown';
      counts[severity] = (counts[severity] ?? 0) + 1;
      if (!GATED.has(severity)) continue;
      const url = typeof advisory?.url === 'string' ? advisory.url : '';
      gated.push({
        package: name,
        advisory: url.split('/').pop() || `advisory-${advisory?.id ?? 'unknown'}`,
        severity,
        title: typeof advisory?.title === 'string' ? advisory.title : '(no title)',
      });
    }
  }
  return { gated, counts, problems };
}

/** The problems with `payload` under these acknowledgements; empty means pass. */
export function checkDependencyAudit(
  payload,
  { packages = ACKNOWLEDGED_PACKAGES, criticals = ACKNOWLEDGED_CRITICAL } = {},
) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      problems: ['The audit payload is not an object of package -> advisories.'],
      gated: [],
      counts: {},
    };
  }
  const { gated, counts, problems } = gatedAdvisories(payload);

  for (const entry of [...packages, ...criticals]) {
    if (!entry.reason?.trim() || (entry.reachedBy !== undefined && !entry.reachedBy.trim())) {
      problems.push(
        `The acknowledgement of ${entry.package} has no reason or path: say who looked, and why.`,
      );
    }
  }

  const acknowledged = new Set(packages.map((entry) => entry.package));
  for (const entry of gated) {
    if (acknowledged.has(entry.package)) continue;
    problems.push(
      `${entry.package} carries a ${entry.severity} advisory nobody has acknowledged: ${entry.advisory}, ${entry.title}.`,
    );
  }

  const namedCriticals = new Set(criticals.map((entry) => `${entry.package} ${entry.advisory}`));
  for (const entry of gated) {
    if (entry.severity !== 'critical' || namedCriticals.has(`${entry.package} ${entry.advisory}`))
      continue;
    problems.push(
      `${entry.package} ${entry.advisory} is CRITICAL and not named in ACKNOWLEDGED_CRITICAL: ${entry.title}. ` +
        'A package-level acknowledgement deliberately does not cover a critical.',
    );
  }

  const gatedPackages = new Set(gated.map((entry) => entry.package));
  for (const entry of packages) {
    if (gatedPackages.has(entry.package)) continue;
    problems.push(
      `ACKNOWLEDGED_PACKAGES still excuses ${entry.package}, which has no high or critical advisory any more. ` +
        'Delete the entry: a stale one reads exactly like a live one.',
    );
  }
  const gatedPairs = new Set(gated.map((entry) => `${entry.package} ${entry.advisory}`));
  for (const entry of criticals) {
    if (gatedPairs.has(`${entry.package} ${entry.advisory}`)) continue;
    problems.push(
      `ACKNOWLEDGED_CRITICAL still names ${entry.package} ${entry.advisory}, which the audit no longer reports. Delete it.`,
    );
  }
  return { problems, gated, counts };
}

function auditPayload(root) {
  const injected = process.env.DEPENDENCY_AUDIT_INPUT;
  if (injected !== undefined) return JSON.parse(readFileSync(injected, 'utf8'));
  const audit = spawnSync('bun', ['audit', '--json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (audit.error) throw audit.error;
  // Exit 1 means "some advisory exists", not "the audit failed": only stdout tells.
  const stdout = audit.stdout.trim();
  if (!stdout) {
    throw new Error(
      'bun audit wrote no JSON, so nothing could be read. An audit that did not happen is not a pass.\n' +
        `stderr: ${audit.stderr.trim() || '(empty)'}`,
    );
  }
  return JSON.parse(stdout);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let payload;
  try {
    payload = auditPayload(root);
  } catch (error) {
    console.error(`Dependency audit FAILED: ${error.message}`);
    process.exit(1);
  }
  const { problems, gated, counts } = checkDependencyAudit(payload);
  const summary =
    Object.entries(counts)
      .sort()
      .map(([severity, count]) => `${count} ${severity}`)
      .join(', ') || 'nothing';
  if (problems.length > 0) {
    console.error('Dependency audit FAILED:\n');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error(
      `\n  ${gated.length} advisories at high or above (${summary} in total).\n` +
        '  A dependency you added or widened: raise it past the advisory (an override in package.json\n' +
        '  for a transitive one), or drop it. If that is impossible from here, acknowledge the package\n' +
        '  with its bun.lock path and why the advisory does not reach anything this repository ships.',
    );
    process.exit(1);
  }
  console.log(
    `Dependency audit passed: ${gated.length} advisories at high or above, all in ` +
      `${ACKNOWLEDGED_PACKAGES.length} acknowledged packages, ${ACKNOWLEDGED_CRITICAL.length} criticals named; ` +
      `${summary} in total.`,
  );
}
