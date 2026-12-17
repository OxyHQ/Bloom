// node --test scripts/test-check-node-coverage.mjs: every node of the spec is drawn on every platform, but the ones being ported (scripts/check-node-coverage.mjs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bloomViews,
  compare,
  coverage,
  drawn,
  forPlatform,
  rustTable,
  swiftDeclarations,
} from './check-node-coverage.mjs';

const spec = {
  nodes: {
    $comment: 'kind: { constructors }',
    stack: { constructors: ['HStack', 'VStack'] },
    calendar: { constructors: ['RangeCalendar'] },
  },
};
const sets = (web, android, ios) => ({
  web: new Set(web),
  android: new Set(android),
  ios: new Set(ios),
});

test("a Rust table's names, its comments left out", () => {
  const text =
    'const NODES: &[&str] = &[\n    "Text",\n    // "Commented",\n    "Button", // "Trailing"\n];\nconst OTHER: &[&str] = &["X"];';
  assert.deepEqual([...rustTable(text, 'const NODES: &[&str] = &[')], ['Text', 'Button']);
});

test('the public views a Swift source declares at its top level, whatever their attributes; a private one is no node', () => {
  const text =
    'public struct Kbd: View {}\n@MainActor public func Helper() -> some View {}\npublic typealias Meter = Kbd\nprivate struct Stack: View {}\nstruct Fill {}\nlet x = Text("y")';
  assert.deepEqual([...swiftDeclarations(text)].sort(), ['Helper', 'Kbd', 'Meter']);
});

test('a class, an enum or a member nested in a type is no node (the window `Viewport`, the token enum `ToolbarSpacer`)', () => {
  const text =
    '@MainActor public final class Viewport {}\npublic enum Tokens {\n  public enum ToolbarSpacer: String {}\n  public struct Inner: View {}\n}';
  assert.deepEqual([...swiftDeclarations(text)], []);
});

test('the public views a .bloom source declares, and only views', () => {
  const text =
    'public struct RangeCalendar: View {\n}\npublic struct DateRange: Equatable {\n}\nstruct Private: View {}\npublic struct Box<T>: Equatable, View {\n}';
  assert.deepEqual([...bloomViews(text)].sort(), ['Box', 'RangeCalendar']);
});

test("a platform reads its own alternative, then .native, then the plain file, as the compiler's for_platform", () => {
  const files = [
    'ui/A/X.bloom',
    'ui/A/X.web.bloom',
    'ui/A/Y.bloom',
    'ui/A/Y.native.bloom',
    'ui/A/Z.android.bloom',
  ];
  assert.deepEqual(forPlatform(files, 'web'), ['ui/A/X.web.bloom', 'ui/A/Y.bloom']);
  assert.deepEqual(forPlatform(files, 'android'), [
    'ui/A/X.bloom',
    'ui/A/Y.native.bloom',
    'ui/A/Z.android.bloom',
  ]);
  assert.deepEqual(forPlatform(files, 'ios'), ['ui/A/X.bloom', 'ui/A/Y.native.bloom']);
});

test('a node a platform does not draw fails unless the allowlist names that platform', () => {
  const rows = coverage(spec, sets(['HStack', 'VStack'], ['HStack', 'VStack'], ['HStack']));
  const problems = compare(rows, {});
  assert.equal(problems.length, 2);
  assert.match(problems[0], /`VStack` \(stack\) is not drawn on ios/);
  assert.match(problems[1], /`RangeCalendar` \(calendar\) is not drawn on web, android, ios/);
  const listed = {
    VStack: { missing: ['ios'], owner: 'the iOS agent' },
    RangeCalendar: { missing: ['web', 'android', 'ios'], owner: 'node-coverage' },
  };
  assert.deepEqual(compare(rows, listed), []);
});

test('the allowlist only shrinks: an entry for a drawn platform, a node gone or no owner fails', () => {
  const rows = coverage(
    spec,
    sets(['HStack', 'VStack', 'RangeCalendar'], ['HStack', 'VStack'], ['HStack', 'VStack']),
  );
  const problems = compare(rows, {
    $comment: ['ignored'],
    RangeCalendar: { missing: ['web', 'android', 'ios'], owner: 'node-coverage' },
    Gone: { missing: ['web'], owner: 'someone' },
    VStack: { missing: [], owner: ' ' },
  });
  assert.equal(problems.length, 4);
  assert.match(problems[0], /`RangeCalendar` is drawn on web now/);
  assert.match(problems[3], /`VStack` is drawn on every platform now: remove its entry/);
  // An entry for a node every platform draws, whatever it lists, is stale too.
  const everywhere = coverage(
    spec,
    sets(
      ['HStack', 'VStack', 'RangeCalendar'],
      ['HStack', 'VStack', 'RangeCalendar'],
      ['HStack', 'VStack', 'RangeCalendar'],
    ),
  );
  const stale = compare(everywhere, { RangeCalendar: { missing: [], owner: 'node-coverage' } });
  assert.equal(stale.length, 1);
  assert.match(stale[0], /`RangeCalendar` is drawn on every platform now: remove its entry/);
  assert.match(problems[1], /`Gone` is no longer a node of the spec/);
  assert.match(problems[2], /`VStack` names no owner/);
});

test("the repository's own tables are read, and every LOWERED entry still names the code that lowers it", () => {
  const { sets: real, problems } = drawn();
  assert.deepEqual(problems, []);
  for (const node of ['VStack', 'Text', 'Button']) {
    assert.ok(real.web.has(node) && real.android.has(node) && real.ios.has(node), node);
  }
  // A BloomUI view counts on every platform (`ui/Sources/Sidebar/Sidebar.bloom`).
  assert.ok(real.web.has('Sidebar') && real.android.has('Sidebar') && real.ios.has('Sidebar'));
});
