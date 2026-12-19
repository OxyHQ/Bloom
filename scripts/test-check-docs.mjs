// node --test scripts/test-check-docs.mjs: the docs follow the public API, and every page is published (scripts/check-docs.mjs).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  crowdedLines,
  apiChanges,
  included,
  isApiSource,
  keyChanges,
  optedOut,
  publicLineChanges,
  touchesDocs,
  unpublished,
} from './check-docs.mjs';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');

/** A reader of a change made of `diffs` (file → unified diff) and `sides` (file → [before, after]). */
const reader = (diffs = {}, sides = {}) => ({
  diffOf: (file) => diffs[file] ?? '',
  before: (file) => sides[file]?.[0] ?? '',
  after: (file) => sides[file]?.[1] ?? '',
});

test("the standard library's and BloomUI's sources are API, their tests are not", () => {
  assert.ok(isApiSource('stdlib/Bloom/Time.bloom'));
  assert.ok(isApiSource('ui/Sources/MediaParts/MediaCard.bloom'));
  assert.ok(isApiSource('ui/social/Sources/Stories/StoryTray.bloom'));
  assert.ok(!isApiSource('ui/Tests/MediaPartsTests/MediaPartsTests.bloom'));
  assert.ok(!isApiSource('ui/social/Tests/StoriesTests/StoriesTests.bloom'));
  assert.ok(!isApiSource('stdlib/Bloom/Time.test.bloom'));
  assert.ok(!isApiSource('ui/.bloom/std/Bloom/Time.bloom'));
  assert.ok(!isApiSource('ui/checks/Toolbar.bloom'));
  assert.ok(!isApiSource('examples/Demo/Sources/Feed/Feed.bloom'));
});

test('a public declaration added, removed or changed is an API change', () => {
  const diff = [
    '--- a/ui/Sources/MediaParts/MediaCard.bloom',
    '+++ b/ui/Sources/MediaParts/MediaCard.bloom',
    '+public struct MediaCard: View {',
    '+  public let label: String',
    '-  public var size: Double = 1.0',
    '+  public var size: Space = .md',
    '+  let private_state = 1',
    '+  // public in a comment is not a declaration',
  ].join('\n');
  assert.deepEqual(publicLineChanges({ 'MediaCard.bloom': diff }), [
    'MediaCard.bloom: + public struct MediaCard: View {',
    'MediaCard.bloom: + public let label: String',
    'MediaCard.bloom: + public var size: Space = .md',
    'MediaCard.bloom: - public var size: Double = 1.0',
  ]);
  assert.deepEqual(
    publicLineChanges({ 'Store.bloom': '+@Observable public final class Likes {' }),
    ['Store.bloom: + @Observable public final class Likes {'],
  );
});

test('a public declaration moved, reordered or split into another file is no change', () => {
  assert.deepEqual(
    publicLineChanges({
      'Deck.bloom': '-public struct DeckPanelActions: View {\n-  public let state: DeckState\n',
      'DeckViews.bloom':
        '+public struct DeckPanelActions: View {\n+  public let state: DeckState\n',
    }),
    [],
  );
  assert.deepEqual(
    publicLineChanges({
      'A.bloom': '-public let A = 1\n-public let B = 2\n+public let B = 2\n+public let A = 1',
    }),
    [],
  );
});

test("the spec and bloom.json's keys are API; an edit inside a key list's code is not", () => {
  const before = 'const WEB_KEYS: &[&str] = &["documents", "redirects"];\nconst X: u8 = 1;';
  const after =
    'const WEB_KEYS: &[&str] =\n  &["documents", "redirects", "security"];\nconst X: u8 = 2;';
  assert.deepEqual(keyChanges(before, after), ['WEB_KEYS +security']);
  assert.deepEqual(keyChanges(after, before), ['WEB_KEYS -security']);
  assert.deepEqual(keyChanges(before, before.replace('X: u8 = 1', 'X: u8 = 3')), []);
  assert.deepEqual(
    keyChanges(
      'pub(crate) const APP_LABELS: &[&str] = &[\n  "id",\n];',
      'pub(crate) const APP_LABELS: &[&str] = &[\n  "id",\n  "screensaver",\n];',
    ),
    ['APP_LABELS +screensaver'],
  );
  const layout = 'compiler/crates/lang/src/layout.rs';
  assert.deepEqual(apiChanges([layout], reader({}, { [layout]: [before, after] })), [
    `${layout}: WEB_KEYS +security`,
  ]);
  assert.equal(apiChanges(['compiler/spec/language.json'], reader()).length, 1);
  assert.equal(
    apiChanges(['compiler/spec/nodes/stack.json'], reader()).length,
    1,
    'a node of the spec is its file',
  );
  assert.equal(apiChanges(['compiler/spec/load.cjs'], reader()).length, 0);
});

test('a change to code that is not API is none', () => {
  assert.deepEqual(
    apiChanges(
      [
        'runtime/web/src/focus.ts',
        'compiler/crates/lang/src/emit.rs',
        'ui/Tests/AppShellTests/AppShellTests.bloom',
      ],
      reader({ 'ui/Tests/AppShellTests/AppShellTests.bloom': '+public func helper() {}' }),
    ),
    [],
  );
  assert.deepEqual(
    apiChanges(
      ['ui/Sources/AppShell/AppShell.bloom'],
      reader({
        'ui/Sources/AppShell/AppShell.bloom': '+    let width = 3.0\n-    let width = 2.0',
      }),
    ),
    [],
  );
});

test('docs/ touched, or the pull request opting out, answers an API change', () => {
  assert.ok(touchesDocs(['ui/Sources/MediaParts/MediaCard.bloom', 'docs/media-parts.mdx']));
  assert.ok(!touchesDocs(['ui/Sources/MediaParts/MediaCard.bloom', 'changes/media-card.md']));
  assert.ok(optedOut('bug\nno-docs-needed'));
  assert.ok(optedOut('### A rename no app sees\n\nDocs: none (the constant is internal)\n'));
  assert.ok(optedOut('docs: None'));
  assert.ok(!optedOut(''));
  assert.ok(!optedOut(undefined));
  assert.ok(!optedOut('The docs: none of them mention it'));
  assert.ok(!optedOut('no-docs-needed-later'));
});

test("docsInclude matches as the website's sync does", () => {
  assert.ok(included('bloom-toolchain.mdx', ['bloom-*.mdx']));
  assert.ok(!included('bloomgo.mdx', ['bloom-*.mdx']));
  assert.ok(included('tv.mdx', ['tv.mdx']));
  assert.ok(included('guides/a.mdx', ['guides/*']));
  assert.ok(!included('guides/a/b.mdx', ['guides*.mdx']));
  assert.deepEqual(unpublished(['tv.mdx', 'screensaver.mdx'], ['tv.mdx']), ['screensaver.mdx']);
});

test('every page of the docs is published: the guard holds no exception', () => {
  const docs = join(root, 'docs');
  const pages = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? pages(join(dir, e.name))
        : e.name.endsWith('.mdx')
          ? [relative(docs, join(dir, e.name))]
          : [],
    );
  const config = JSON.parse(readFileSync(join(root, 'bloom-language.docs.config.json'), 'utf8'));
  assert.deepEqual(unpublished(pages(docs), config.docsInclude), []);
});

test('a list of links is one per line, and a reference page counts nothing it lists', () => {
  const many = Array.from({ length: 7 }, (_, i) => `[n${i}](#n${i})`).join(', ');
  assert.deepEqual(crowdedLines(`# Nodes\n\n${many}\n`), [3]);
  assert.deepEqual(crowdedLines('- Taken by: [a](#a), [b](#b)\n'), [1]);
  assert.deepEqual(crowdedLines('- Taken by: [a](#a),\n  [b](#b)\n'), []);
  assert.deepEqual(crowdedLines('Every modifier the language has (786). Each lists\n'), [1]);
  assert.deepEqual(crowdedLines('except the 66 nodes that take only their own\n'), [1]);
  assert.deepEqual(crowdedLines(`| ${many} |\n`), [], 'a table row is one row');
  assert.deepEqual(crowdedLines('See [a](#a) and [b](#b), the tour.\n'), []);
  assert.deepEqual(
    crowdedLines('- Narrower on: [panel](#panel) ([panelWidth](#panelwidth))\n'),
    [],
    'one entry',
  );
});
