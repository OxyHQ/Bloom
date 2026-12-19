// node --test scripts/test-changelog.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { bumpVersion, check, newBesideOld, plan, readFragments, release } from './changelog.mjs';

let root;
const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path) => readFileSync(join(root, path), 'utf8');
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
const fragment = (pkg, bump, section, body) =>
  `---\npackage: '${pkg}'\nbump: ${bump}\nsection: ${section}\n---\n\n${body}\n`;
const said = (pkg, bump, section, existing, optIn, body = '- X.', approved = undefined) =>
  `---\npackage: '${pkg}'\nbump: ${bump}\nsection: ${section}\n${existing ? `existing: ${existing}\n` : ''}${optIn === undefined ? '' : `opt-in: ${optIn}\n`}${approved === undefined ? '' : `approved: ${approved}\n`}---\n\n${body}\n`;
const OWNER = "'the owner, 2026-12-14: one send glyph in every app'";
const stage = () => git('add', '-A');
const commit = (message) =>
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-a', '-m', message);
const setVersion = (dir, version) => {
  const path = join(dir, 'package.json');
  write(path, json({ ...JSON.parse(read(path)), version }));
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bloom-changelog-'));
  write(
    'package.json',
    json({ name: '@oxy.so/bloom', version: '23.9.1', workspaces: ['packages/*'] }),
  );
  write('CHANGELOG.md', '# Changelog\n\n## 23.9.1\n\n### Fixed\n\n- Old.\n');
  write(
    'packages/bloom-language/package.json',
    json({ name: '@oxy.so/bloom-language', version: '1.7.0' }),
  );
  write('packages/bloom-language/CHANGELOG.md', '# Changelog\n\n## 1.7.0\n\n### Added\n\n- Old.\n');
  write(
    'packages/no-changelog/package.json',
    json({ name: '@oxy.so/no-changelog', version: '1.0.0' }),
  );
  write(
    'packages/private/package.json',
    json({ name: 'bloom-private', version: '0.1.0', private: true }),
  );
  write(
    'packages/bloom-language/npm/linux/package.json',
    json({ name: '@oxy.so/platform', version: '1.7.0' }),
  );
  write('changes/README.md', '# Fragments\n');
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a bump moves the right part', () => {
  assert.equal(bumpVersion('23.9.1', 'patch'), '23.9.2');
  assert.equal(bumpVersion('23.9.1', 'minor'), '23.10.0');
  assert.equal(bumpVersion('0.5.0', 'major'), '1.0.0');
});

test('a fragment names a known package, a bump, a section and a list item', () => {
  write('changes/good.md', fragment('@oxy.so/bloom', 'minor', 'Added', '- Good.'));
  write(
    'changes/bad.md',
    '---\npackage: @oxy.so/nope\nbump: huge\nsection: News\nextra: 1\n---\n\nNot a list item.\n',
  );
  write('changes/no-front.md', '- No fields.\n');
  write('changes/private.md', fragment('bloom-private', 'patch', 'Fixed', '- X.'));
  write('changes/platform.md', fragment('@oxy.so/platform', 'patch', 'Fixed', '- X.'));
  const { fragments, errors } = readFragments(root);
  assert.deepEqual(
    fragments.map((f) => f.file),
    [join('changes', 'good.md')],
  );
  assert.equal(errors.length, 4);
  const bad = errors.find((error) => error.includes('bad.md'));
  for (const part of [
    'unknown field extra',
    'package "@oxy.so/nope"',
    'bump "huge"',
    'section "News"',
    'list item',
  ])
    assert.ok(bad.includes(part), `${bad} names ${part}`);
  assert.ok(errors.some((error) => error.includes('no-front.md')));
  assert.ok(errors.some((error) => error.includes('"bloom-private" is none of')));
  assert.ok(errors.some((error) => error.includes('"@oxy.so/platform" is none of')));
});

test('the plan asks for the largest bump of a package', () => {
  write('changes/a.md', fragment('@oxy.so/bloom-language', 'patch', 'Fixed', '- A.'));
  write('changes/b.md', fragment('@oxy.so/bloom-language', 'minor', 'Added', '- B.'));
  const { releases, errors } = plan(root);
  assert.deepEqual(errors, []);
  assert.equal(releases.length, 1);
  assert.equal(releases[0].bump, 'minor');
  assert.equal(releases[0].wanted, '1.8.0');
});

test('a release compiles the fragments under the new versions and deletes them', () => {
  write('changes/halo.md', fragment('@oxy.so/bloom', 'minor', 'Added', '- Halo.'));
  write('changes/fix.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- Fix one.\n- Fix two.'));
  write(
    'changes/own-screen.md',
    fragment('@oxy.so/bloom-language', 'minor', 'Added', '- Own screen.'),
  );
  write('changes/peer.md', fragment('@oxy.so/bloom-language', 'minor', 'Compatibility', '- Peer.'));

  assert.match(
    release(root).errors.join('\n'),
    /already released: bump its package\.json version first/,
  );
  setVersion('.', '23.9.2');
  setVersion('packages/bloom-language', '1.8.0');
  assert.match(
    release(root).errors.join('\n'),
    /ask for a minor \(23\.10\.0\), its package\.json is 23\.9\.2/,
  );
  assert.ok(existsSync(join(root, 'changes/halo.md')), 'a refused release changes nothing');
  setVersion('.', '23.10.0');

  assert.deepEqual(release(root).errors, []);
  assert.equal(
    read('CHANGELOG.md'),
    '# Changelog\n\n## 23.10.0\n\n`@oxy.so/bloom-language` 1.8.0 ships beside it.\n\n### Added\n\n- Halo.\n\n### Fixed\n\n- Fix one.\n- Fix two.\n\n## 23.9.1\n\n### Fixed\n\n- Old.\n',
  );
  assert.equal(
    read('packages/bloom-language/CHANGELOG.md'),
    '# Changelog\n\n## 1.8.0\n\n### Compatibility\n\n- Peer.\n\n### Added\n\n- Own screen.\n\n## 1.7.0\n\n### Added\n\n- Old.\n',
  );
  assert.deepEqual(readFragments(root).fragments, []);
  assert.ok(existsSync(join(root, 'changes/README.md')));
});

test('a release of named packages compiles only theirs; the others stay pending', () => {
  write('changes/fix.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- Fix.'));
  write('changes/lang.md', fragment('@oxy.so/bloom-language', 'minor', 'Added', '- Lang.'));
  setVersion('.', '23.9.2');
  assert.match(
    release(root, ['@oxy.so/nope']).errors.join('\n'),
    /@oxy\.so\/nope has no fragments to release/,
  );
  assert.deepEqual(release(root, ['@oxy.so/bloom']).errors, []);
  assert.match(read('CHANGELOG.md'), /^# Changelog\n\n## 23\.9\.2\n\n### Fixed\n\n- Fix\.\n/);
  assert.equal(
    read('packages/bloom-language/CHANGELOG.md'),
    '# Changelog\n\n## 1.7.0\n\n### Added\n\n- Old.\n',
  );
  assert.deepEqual(
    readFragments(root).fragments.map((f) => f.package),
    ['@oxy.so/bloom-language'],
  );
});

test('a release of a package with no CHANGELOG.md yet writes its first one', () => {
  write('changes/first.md', fragment('@oxy.so/no-changelog', 'minor', 'Added', '- First.'));
  setVersion('packages/no-changelog', '1.1.0');
  assert.deepEqual(release(root).errors, []);
  assert.equal(
    read('packages/no-changelog/CHANGELOG.md'),
    '# Changelog\n\n## 1.1.0\n\n### Added\n\n- First.\n',
  );
});

test('check: a CHANGELOG edit outside a release fails, a release passes, a fragment passes', () => {
  write('changes/x.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- X.'));
  assert.deepEqual(check(root, 'HEAD').errors, []);

  write('CHANGELOG.md', '# Changelog\n\n## Unreleased\n\n- New.\n\n## 23.9.1\n');
  const { errors } = check(root, 'HEAD');
  assert.ok(
    errors.some((error) => /CHANGELOG\.md changed, but @oxy\.so\/bloom stays 23\.9\.1/.test(error)),
  );
  assert.ok(errors.some((error) => /"## Unreleased" section/.test(error)));

  write('CHANGELOG.md', '# Changelog\n\n## 23.9.2\n\n### Fixed\n\n- X.\n\n## 23.9.1\n');
  setVersion('.', '23.9.2');
  rmSync(join(root, 'changes/x.md'));
  assert.deepEqual(check(root, 'HEAD').errors, []);

  write('packages/bloom-language/CHANGELOG.md', '# Changelog\n\n## 1.7.0\n\n- Edited.\n');
  assert.match(
    check(root, 'HEAD').errors.join('\n'),
    /packages\/bloom-language\/CHANGELOG\.md changed, but @oxy\.so\/bloom-language stays 1\.7\.0/,
  );
});

test('check: moving an old entry out of a CHANGELOG into a fragment passes', () => {
  write(
    'CHANGELOG.md',
    '# Changelog\n\n## Unreleased\n\n### Added\n\n- Pending.\n\n## 23.9.1\n\n### Fixed\n\n- Old.\n',
  );
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '-q',
    '-a',
    '-m',
    'an Unreleased section',
  );
  write('CHANGELOG.md', '# Changelog\n\n## 23.9.1\n\n### Fixed\n\n- Old.\n');
  write('changes/pending.md', fragment('@oxy.so/bloom', 'minor', 'Added', '- Pending.'));
  assert.deepEqual(check(root, 'HEAD').errors, []);
});

test('check: a base it cannot diff against is an error, not a pass', () => {
  assert.match(check(root, 'HEAD~5').errors.join('\n'), /cannot diff against HEAD~5/);
});

test('existing and opt-in are read; a wrong value or an empty opt-in is an error', () => {
  write(
    'changes/good.md',
    said('@oxy.so/bloom', 'minor', 'Added', 'changed', "'`.bottomToolbar(.docked)`'"),
  );
  write('changes/wrong.md', said('@oxy.so/bloom', 'patch', 'Fixed', 'maybe'));
  write('changes/empty.md', said('@oxy.so/bloom', 'patch', 'Fixed', 'changed', ''));
  const { fragments, errors } = readFragments(root);
  assert.deepEqual(
    fragments.map((f) => [f.existing, f.optIn]),
    [['changed', '`.bottomToolbar(.docked)`']],
  );
  assert.match(errors.join('\n'), /wrong\.md: existing "maybe" is none of unchanged, changed/);
  assert.match(errors.join('\n'), /empty\.md: opt-in is empty/);
});

test('check: a fragment the change adds names existing; one already on main need not', () => {
  write('changes/old.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- Old, before the field.'));
  stage();
  commit('an old fragment');
  write('changes/new.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- New.'));
  stage();
  const errors = check(root, 'HEAD').errors.join('\n');
  assert.match(errors, /new\.md: names no "existing: unchanged \| changed"/);
  assert.doesNotMatch(errors, /old\.md/);

  write('changes/new.md', said('@oxy.so/bloom', 'patch', 'Fixed', 'unchanged'));
  assert.deepEqual(check(root, 'HEAD').errors, []);

  // Editing an old fragment makes it the change's own.
  write('changes/old.md', fragment('@oxy.so/bloom', 'patch', 'Fixed', '- Old, edited.'));
  assert.match(check(root, 'HEAD').errors.join('\n'), /old\.md: names no "existing/);
});

test('check: in runtime/, ui/ or stdlib/, existing: changed needs its opt-in', () => {
  for (const dir of ['runtime/web/src', 'ui/AppShell', 'stdlib/Bloom']) {
    write(`${dir}/x.bloom`, `// ${dir}\n`);
    write('changes/bar.md', said('@oxy.so/bloom', 'minor', 'Added', 'changed'));
    stage();
    assert.match(
      check(root, 'HEAD').errors.join('\n'),
      /bar\.md: "existing: changed" in a change to runtime\/, ui\/, stdlib\/ needs "opt-in:/,
      dir,
    );
    write(
      'changes/bar.md',
      said('@oxy.so/bloom', 'minor', 'Added', 'changed', '`.bottomToolbar(.docked)`'),
    );
    assert.deepEqual(check(root, 'HEAD').errors, [], dir);
    git('reset', '-q', '--hard', 'HEAD');
    git('clean', '-qfd');
  }
});

test('check: in runtime/, ui/ or stdlib/, existing: changed may instead name who approved it, global by design', () => {
  write('ui/Send.bloom', '// one glyph everywhere\n');
  write(
    'changes/send.md',
    said('@oxy.so/bloom', 'minor', 'Changed', 'changed', undefined, '- Send.', OWNER),
  );
  stage();
  assert.deepEqual(check(root, 'HEAD').errors, []);
  const [send] = readFragments(root).fragments.filter((f) => f.file.endsWith('send.md'));
  assert.equal(send.approved, 'the owner, 2026-12-14: one send glyph in every app');
  // Neither an opt-in nor an approval: the error names both ways.
  write('changes/send.md', said('@oxy.so/bloom', 'minor', 'Changed', 'changed'));
  assert.match(
    check(root, 'HEAD').errors.join('\n'),
    /send\.md: .*needs "opt-in:.*or, for a change global by design, "approved:/,
  );
});

test('an empty approved is an error', () => {
  write(
    'changes/blank.md',
    said('@oxy.so/bloom', 'patch', 'Fixed', 'changed', undefined, '- X.', ''),
  );
  assert.match(readFragments(root).errors.join('\n'), /blank\.md: approved is empty/);
});

test('check: in runtime/, ui/ or stdlib/, a Changed or Breaking entry says existing: changed', () => {
  write('ui/BottomBar.bloom', '// changed in place\n');
  write('changes/changed.md', said('@oxy.so/bloom', 'minor', 'Changed', 'unchanged'));
  write('changes/breaking.md', said('@oxy.so/bloom', 'major', 'Breaking', 'unchanged'));
  write('changes/added.md', said('@oxy.so/bloom', 'minor', 'Added', 'unchanged'));
  stage();
  const errors = check(root, 'HEAD').errors;
  assert.equal(errors.length, 2, errors.join('\n'));
  assert.match(errors.join('\n'), /changed\.md: a Changed entry in a change to/);
  assert.match(errors.join('\n'), /breaking\.md: a Breaking entry in a change to/);
  write('changes/changed.md', said('@oxy.so/bloom', 'minor', 'Changed', 'changed', '`.docked`'));
  write('changes/breaking.md', said('@oxy.so/bloom', 'major', 'Breaking', 'changed', '`.docked`'));
  assert.deepEqual(check(root, 'HEAD').errors, []);
});

test('check: outside runtime/, ui/ and stdlib/ a changed fragment needs no opt-in', () => {
  write('compiler/x.rs', '// a diagnostic\n');
  write('changes/diag.md', said('@oxy.so/bloom', 'minor', 'Changed', 'changed'));
  stage();
  assert.deepEqual(check(root, 'HEAD').errors, []);
});

test('newBesideOld reads only the fragments the change touched', () => {
  const fragments = [
    { file: 'changes/a.md', section: 'Changed', existing: 'unchanged' },
    { file: 'changes/b.md', section: 'Changed' },
  ];
  assert.deepEqual(newBesideOld(fragments, [], ['ui/x.bloom']), []);
  assert.equal(newBesideOld(fragments, ['changes/a.md'], ['ui/x.bloom']).length, 1);
  assert.deepEqual(newBesideOld(fragments, ['changes/a.md'], ['compiler/x.rs']), []);
});

test('a release compiles only the body: existing, opt-in and approved never reach the CHANGELOG', () => {
  write(
    'changes/bar.md',
    said('@oxy.so/bloom', 'patch', 'Fixed', 'changed', '`.docked`', '- Bar.', OWNER),
  );
  setVersion('.', '23.9.2');
  assert.deepEqual(release(root).errors, []);
  assert.equal(
    read('CHANGELOG.md'),
    '# Changelog\n\n## 23.9.2\n\n### Fixed\n\n- Bar.\n\n## 23.9.1\n\n### Fixed\n\n- Old.\n',
  );
});

test('the installed CLI records changes from its own and embedded web releases exactly once', () => {
  const sdk = '@oxy.so/bloom-language-compiler';
  const web = '@oxy.so/bloom-language';
  const dir = 'packages/compiler';
  const notes = () => JSON.parse(read(`${dir}/compatibility.json`)).releases;
  write(`${dir}/package.json`, json({ name: sdk, version: '2.3.0' }));
  write(`${dir}/CHANGELOG.md`, '# Changelog\n\n## 2.2.0\n');
  write('changes/web.md', said(web, 'patch', 'Changed', 'changed', '.tabs()', '- Tabs.'));
  write('changes/sdk.md', said(sdk, 'minor', 'Changed', 'changed', undefined, '- Send.', OWNER));
  write('changes/old.md', fragment(sdk, 'patch', 'Changed', '- Older.'));
  write('changes/new.md', said(sdk, 'minor', 'Added', 'unchanged', undefined));
  assert.deepEqual(release(root, [sdk]).errors, []);
  let record = notes()['2.3.0'];
  assert.equal(record.previous, '2.2.0');
  assert.equal(record.unclassified, 1);
  assert.equal(record.changes.length, 2);
  assert.equal(record.changes[0].approved, OWNER.slice(1, -1));
  assert.equal(record.changes[1].optIn, '.tabs()');
  assert.equal(record.changes[1].body, '- Tabs.');
  // The same web change now gets its own release together with a later fix.
  setVersion('packages/bloom-language', '1.7.1');
  write('changes/later.md', said(web, 'patch', 'Changed', 'changed', '.menus()', '- Menus.'));
  assert.deepEqual(release(root, [web]).errors, []);
  setVersion(dir, '2.3.1');
  write('changes/next.md', said(sdk, 'patch', 'Fixed', 'unchanged', undefined));
  assert.deepEqual(release(root, [sdk]).errors, []);
  record = notes()['2.3.1'];
  assert.equal(record.previous, '2.3.0');
  assert.equal(record.unclassified, 0);
  assert.deepEqual(
    record.changes.map((change) => change.body),
    ['- Menus.'],
  );
  assert.equal(notes()['2.3.0'].changes.length, 2);
});

test('check: a release leaves no fragment of the package it releases (one that landed on main ahead of it in the queue)', () => {
  write('changes/a.md', said('@oxy.so/bloom', 'patch', 'Fixed', 'unchanged'));
  write('changes/b.md', said('@oxy.so/bloom-language', 'minor', 'Added', 'unchanged'));
  stage();
  commit('fragments on main');
  // The release compiled a.md, but b.md's release is not this package's: it may stay.
  rmSync(join(root, 'changes/a.md'));
  write('CHANGELOG.md', '# Changelog\n\n## 23.9.2\n\n### Fixed\n\n- X.\n\n## 23.9.1\n');
  setVersion('.', '23.9.2');
  assert.deepEqual(check(root, 'HEAD').errors, []);
  // A fragment of the released package that the release never saw (it merged ahead of it) fails it.
  write('changes/late.md', said('@oxy.so/bloom', 'minor', 'Added', 'unchanged'));
  assert.match(
    check(root, 'HEAD').errors.join('\n'),
    /@oxy\.so\/bloom 23\.9\.2 is released, but changes\/late\.md is not in it/,
  );
});

test('approved names the owner or the coordinator, with a date and why: an agent cannot approve', () => {
  for (const [name, who] of [
    ['owner.md', "'the owner, 2026-12-14: one send glyph in every app'"],
    ['coordinator.md', "'coordinator, 2026-12-20: drawing documented modifiers that were ignored'"],
    ['the-coordinator.md', "'the coordinator, 2026-12-17: a parity fix'"],
  ])
    write(
      `changes/${name}`,
      said('@oxy.so/bloom', 'patch', 'Fixed', 'changed', undefined, '- X.', who),
    );
  assert.deepEqual(readFragments(root).errors, []);
  write(
    'changes/lead.md',
    said(
      '@oxy.so/bloom',
      'patch',
      'Fixed',
      'changed',
      undefined,
      '- X.',
      "'Gemies lead, 2026-12-19: tel/sms open the system app'",
    ),
  );
  write(
    'changes/undated.md',
    said('@oxy.so/bloom', 'patch', 'Fixed', 'changed', undefined, '- X.', "'the owner: why'"),
  );
  const errors = readFragments(root).errors.join('\n');
  assert.match(errors, /lead\.md: approved "Gemies lead, .*names no one who may approve/);
  assert.match(errors, /undated\.md: approved .*names no one who may approve/);
});
