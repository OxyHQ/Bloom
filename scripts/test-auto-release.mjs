// Fixture tests for scripts/auto-release.mjs: which releases merge by themselves, and what the pull request says.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyVersions, bodyOf, holds, titleOf } from './auto-release.mjs';

const frag = (o) => ({ file: 'changes/x.md', section: 'Added', existing: 'unchanged', ...o });
const rel = (name, fragments, o = {}) => ({
  name,
  dir: 'compiler',
  last: '2.6.0',
  wanted: '2.7.0',
  bump: 'minor',
  fragments,
  ...o,
});
const COMPILER = '@oxy.so/bloom-language-compiler';
const LANGUAGE = '@oxy.so/bloom-language';

test('new API and fixes merge by themselves', () => {
  assert.deepEqual(
    holds([rel(COMPILER, [frag({}), frag({ section: 'Fixed' })]), rel(LANGUAGE, [frag({})])]),
    [],
  );
  assert.deepEqual(
    holds([rel(COMPILER, [frag({ existing: 'changed', optIn: '.bottomToolbar(.docked)' })])]),
    [],
  );
});

test('a Breaking entry, an approved global change, an unclassified fragment, a major or the codemod wait for a person', () => {
  assert.equal(
    holds([
      rel(COMPILER, [frag({ section: 'Breaking', existing: 'changed', approved: 'the owner' })]),
    ]).length,
    2,
  );
  assert.equal(
    holds([rel(COMPILER, [frag({ existing: 'changed', approved: 'the owner' })])]).length,
    1,
  );
  assert.equal(holds([rel(COMPILER, [frag({ existing: undefined })])]).length, 1);
  assert.equal(holds([rel(COMPILER, [frag({ existing: 'changed' })])]).length, 1);
  assert.equal(holds([rel(COMPILER, [frag({})], { bump: 'major', wanted: '3.0.0' })]).length, 1);
  assert.equal(holds([rel('@oxy.so/bloom-language-codemod', [frag({})])]).length, 1);
});

test('the title and body name every version, and say whether it waits', () => {
  const releases = [
    rel(COMPILER, [frag({})]),
    rel(LANGUAGE, [frag({})], { last: '3.6.0', wanted: '3.7.0' }),
  ];
  assert.equal(
    titleOf(releases),
    'chore(release): the language compiler 2.7.0, the language 3.7.0',
  );
  assert.match(bodyOf(releases, []), /merges once CI is green/);
  assert.match(
    bodyOf(releases, ['changes/x.md: a Breaking entry']),
    /waits for a person[\s\S]*a Breaking entry/,
  );
});

test("the compiler's platform packages take the compiler's version", () => {
  const root = mkdtempSync(join(tmpdir(), 'auto-release-'));
  try {
    const pkg = (dir, version) => {
      mkdirSync(join(root, dir), { recursive: true });
      writeFileSync(
        join(root, dir, 'package.json'),
        `{\n  "name": "x",\n  "version": "${version}"\n}\n`,
      );
    };
    pkg('compiler', '2.6.0');
    pkg('compiler/npm/linux-x64-gnu', '2.6.0');
    pkg('runtime/web', '3.6.0');
    applyVersions(root, [
      rel(COMPILER, []),
      rel(LANGUAGE, [], { dir: 'runtime/web', wanted: '3.7.0' }),
    ]);
    const version = (dir) =>
      JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')).version;
    assert.equal(version('compiler'), '2.7.0');
    assert.equal(version('compiler/npm/linux-x64-gnu'), '2.7.0');
    assert.equal(version('runtime/web'), '3.7.0');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
