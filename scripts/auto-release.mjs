#!/usr/bin/env node
/**
 * The release pull request, opened by CI (.github/workflows/release-pr.yml) when `main` holds changelog fragments
 * (docs/releasing.mdx#automatic-release-pull-requests). It does by itself what a person does in "A release": the versions the
 * fragments ask for, the compiler's platform packages with the compiler, `changelog:release`, the lockfile. It never publishes:
 * merging the pull request is the release, and Release packages publishes it from CI with npm trusted publishing (OIDC).
 *
 * Whether it merges by itself (`automerge`): only when every pending fragment is new API or a fix apps see nothing of until they
 * ask (`existing: unchanged`, or `existing: changed` with its `opt-in:`), in the compiler and the language. It waits for a person
 * on a `Breaking` entry, an `approved:` global change, a fragment that does not say `existing`, a `major` bump, or a package
 * whose peers a person moves (the codemod).
 *
 *   node scripts/auto-release.mjs plan    writes release, automerge, title, body_file, holds to GITHUB_OUTPUT (or prints them)
 *   node scripts/auto-release.mjs apply   sets each released package's version (and the compiler's platform packages')
 */

import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan } from './changelog.mjs';

/** The packages a release pull request may move by itself, and how its title names them. */
export const NAMES = {
  '@oxy.so/bloom-language-compiler': 'the language compiler',
  '@oxy.so/bloom-language': 'the language',
  '@oxy.so/bloom-language-codemod': 'the codemod',
};
const AUTOMATIC = new Set(['@oxy.so/bloom-language-compiler', '@oxy.so/bloom-language']);

/** Why the release waits for a person (empty: it merges once CI is green). */
export function holds(releases) {
  const reasons = [];
  for (const release of releases) {
    if (!AUTOMATIC.has(release.name))
      reasons.push(
        `${release.name} is released too: a person moves its peers (docs/releasing.mdx)`,
      );
    if (release.bump === 'major') reasons.push(`${release.name} asks for a major version`);
    for (const f of release.fragments) {
      if (f.section === 'Breaking') reasons.push(`${f.file}: a Breaking entry`);
      if (f.approved) reasons.push(`${f.file}: a global change (approved: ${f.approved})`);
      if (f.existing === undefined)
        reasons.push(`${f.file}: does not say what apps already see (existing)`);
      else if (f.existing === 'changed' && !f.optIn && !f.approved)
        reasons.push(`${f.file}: changes what apps already see without an opt-in`);
    }
  }
  return reasons;
}

export const titleOf = (releases) =>
  `chore(release): ${releases.map((r) => `${NAMES[r.name] ?? r.name} ${r.wanted}`).join(', ')}`;

export function bodyOf(releases, reasons) {
  const lines = [
    'The release the changelog fragments on `main` ask for, opened by `release-pr.yml` (`scripts/auto-release.mjs`). Merging it is',
    'the release: Release packages publishes it from CI (npm trusted publishing, OIDC).',
    '',
  ];
  for (const r of releases) {
    lines.push(
      `- **${r.name}** ${r.last ?? '(none)'} → ${r.wanted} (${r.bump}), ${r.fragments.length} fragment(s):`,
    );
    for (const f of r.fragments) lines.push(`  - ${f.section}: \`${f.file}\``);
  }
  lines.push('');
  if (reasons.length) {
    lines.push('**This release waits for a person** (review, then enqueue it):', '');
    for (const reason of reasons) lines.push(`- ${reason}`);
  } else {
    lines.push(
      'Every entry is new API or a fix apps see only once they ask for it: it merges once CI is green.',
    );
  }
  return lines.join('\n');
}

/** Sets each released package's version to the one its fragments ask for; the compiler's platform packages follow it. */
export function applyVersions(root, releases) {
  const setVersion = (file, version) => {
    const text = readFileSync(file, 'utf8');
    const next = text.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`);
    if (next === text && !text.includes(`"version": "${version}"`))
      throw new Error(`${file} has no version`);
    writeFileSync(file, next);
  };
  for (const r of releases) {
    setVersion(join(root, r.dir, 'package.json'), r.wanted);
    if (r.name === '@oxy.so/bloom-language-compiler') {
      const npm = join(root, r.dir, 'npm');
      for (const platform of readdirSync(npm, { withFileTypes: true }))
        if (platform.isDirectory()) setVersion(join(npm, platform.name, 'package.json'), r.wanted);
    }
  }
}

function main([command]) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const { releases, errors } = plan(root);
  if (errors.length) {
    for (const error of errors) console.error(`auto-release: ${error}`);
    process.exit(1);
  }
  // Only what is not bumped yet: a package already at the version its fragments ask for is a release in progress.
  const pending = releases.filter((r) => r.version === r.last);
  if (command === 'apply') {
    applyVersions(root, pending);
    for (const r of pending) console.log(`auto-release: ${r.name} ${r.last} -> ${r.wanted}`);
    return;
  }
  if (command !== 'plan') {
    console.error('usage: auto-release.mjs plan|apply');
    process.exit(2);
  }
  const out = (key, value) =>
    process.env.GITHUB_OUTPUT
      ? appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)
      : console.log(`${key}=${value}`);
  if (pending.length === 0) {
    out('release', 'false');
    return;
  }
  const reasons = holds(pending);
  const bodyFile = join(process.env.RUNNER_TEMP ?? root, 'release-pr-body.md');
  writeFileSync(bodyFile, `${bodyOf(pending, reasons)}\n`);
  out('release', 'true');
  out('automerge', reasons.length ? 'false' : 'true');
  out('title', titleOf(pending));
  out('body_file', bodyFile);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
