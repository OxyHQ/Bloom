// node --test scripts/test-check-modifier-coverage.mjs: every modifier of the spec is drawn on every platform it means something on,
// but the ones being drawn now (scripts/check-modifier-coverage.mjs), as scripts/probe-modifier-coverage.mjs measures it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compare, gaps, stale } from './check-modifier-coverage.mjs';
import {
  codeOnly,
  kotlinFunctions,
  kotlinParam,
  kotlinVerdict,
  namedArguments,
  probeBody,
  probeCases,
  prober,
  readReports,
  swiftMethod,
  swiftTypes,
  swiftVerdict,
} from './probe-modifier-coverage.mjs';

const spec = {
  universal: ['padding', 'documentTitle'],
  modifiers: { padding: ['padding'], documentTitle: ['value'], hue: ['chipHue'], tint: ['tone'] },
  modifierPlatforms: { documentTitle: ['web'] },
  nodes: {
    $comment: 'kind: { constructors, modifiers }',
    chip: { constructors: ['Chip'], modifiers: ['hue', 'tint'] },
  },
  signatures: { Chip: ['...children'] },
};
const pairs = {
  '*.padding': {},
  '*.documentTitle': { missing: { android: 'the Compose backend writes nothing for it' } },
  'Chip.hue': {
    missing: { web: "the node's own `hue` is `() => {}`", ios: "BloomUI's `Chip` has no `hue`" },
  },
  'Chip.tint': {},
};

test("a modifier's probes: a universal one on a stack, a node's own on each constructor, each constructor alone", () => {
  assert.deepEqual(
    probeCases(spec).map((c) => c.id),
    ['*.padding', '*.documentTitle', 'Chip.', 'Chip.hue', 'Chip.tint'],
  );
});

test('a gap is a platform the modifier means something on; the spec says where one means nothing (modifierPlatforms)', () => {
  assert.deepEqual(gaps(spec, pairs), [
    { id: 'Chip.hue', missing: ['ios', 'web'], why: pairs['Chip.hue'].missing },
  ]);
});

test('the measure is the spec’s: a pair it lacks, a pair the spec no longer has, a platform list of nothing', () => {
  assert.deepEqual(stale(spec, pairs), []);
  const { 'Chip.tint': _, ...lacking } = pairs;
  assert.match(stale(spec, lacking)[0], /1 pair\(s\) not measured \(Chip\.tint\)/);
  assert.match(
    stale(spec, { ...pairs, 'Chip.gone': {} })[0],
    /1 the spec no longer has \(Chip\.gone\)/,
  );
  const bad = { ...spec, modifierPlatforms: { documentTitle: ['tv'], nothing: ['web'] } };
  const problems = stale(bad, pairs).join('\n');
  assert.match(problems, /`documentTitle` lists no platforms/);
  assert.match(problems, /`nothing` is no modifier of the spec/);
});

test('the allowlist: a gap it does not list fails; an entry drawn now, gone, or with no owner fails; the list only shrinks', () => {
  const rows = gaps(spec, pairs);
  assert.match(
    compare(rows, {}, pairs).join('\n'),
    /`Chip\.hue` is not drawn on ios[\s\S]*`Chip\.hue` is not drawn on web/,
  );
  assert.deepEqual(
    compare(rows, { 'Chip.hue': { missing: ['ios', 'web'], owner: 'the iOS agent' } }, pairs),
    [],
  );
  const listed = {
    'Chip.hue': { missing: ['ios', 'web', 'android'], owner: ' ' },
    'Chip.tint': { missing: ['web'], owner: 'x' },
    'Chip.gone': { missing: ['web'], owner: 'x' },
  };
  const problems = compare(rows, listed, pairs).join('\n');
  assert.match(problems, /`Chip\.hue` names no owner/);
  assert.match(problems, /`Chip\.hue` is drawn on android now/);
  assert.match(problems, /`Chip\.tint` is drawn on every platform now/);
  assert.match(problems, /`Chip\.gone` is no longer a modifier of its node/);
});

test("a probe's calls, from the spec: a token by its Swift name, the trailing optional parameters left out, a node's own set", () => {
  const real = JSON.parse(
    readFileSync(new URL('../compiler/spec/language.json', import.meta.url), 'utf8'),
  );
  const names = JSON.parse(
    readFileSync(new URL('../compiler/spec/modifier-signatures.json', import.meta.url), 'utf8'),
  );
  const write = prober(real, names);
  // `chipHue`'s first token by its Swift name; `.padding(_ edge: Edge? = none, _ value: Padding)` gives the edge, which comes first.
  assert.match(write.call('hue', 'chip', 'Chip'), /^\.hue\(\.[a-z]\w*\)$/);
  assert.match(write.call('padding', null, 'VStack'), /^\.padding\(\.all, \.\w+\)$/);
  assert.equal(write.call('onPress', null, 'VStack'), '.onPress { }');
  assert.equal(write.call('grow', null, 'VStack'), '.grow()');
  assert.equal(write.construct('VStack'), 'VStack { Text("x") }');
  // In a parent, as a view is in an app; a presented node where it is presented; a screen's chrome on the root view.
  assert.deepEqual(probeBody(real, write, { node: 'VStack', kind: null, modifier: 'grow' }), [
    '    VStack {',
    '      VStack { Text("x") }',
    '        .grow()',
    '    }',
  ]);
  assert.deepEqual(probeBody(real, write, { node: 'Dialog', kind: 'dialog', modifier: null }), [
    '    Text("x").dialog($flag, Dialog { Text("x") })',
  ]);
  assert.equal(
    probeBody(real, write, { node: 'VStack', kind: null, modifier: 'title' })[0],
    '    VStack { Text("x") }',
  );
});

test("the compiler's reports, each in the probe whose view holds its line", () => {
  const cases = [{ id: 'Chip.hue', file: 'Sources/Probe/P0.bloom', start: 1, end: 12 }];
  const text =
    'error[B0960]: the DOM renderer does not draw `.hue` yet\n   --> Sources/Probe/P0.bloom:10:8\n\n' +
    "/tmp/x/Sources/Probe/P0.bloom:9:5: kotlin-compose: `Chip`'s `.hue` is not supported by this backend yet\n" +
    'warning[B0532]: an `Avatar` with no name\n   --> Sources/Probe/P0.bloom:9:5\n';
  assert.deepEqual(readReports(text, cases), [
    { id: 'Chip.hue', platform: 'web', message: 'the DOM renderer does not draw `.hue` yet' },
    {
      id: 'Chip.hue',
      platform: 'android',
      message: "`Chip`'s `.hue` is not supported by this backend yet",
    },
  ]);
});

test('comments and strings are blanked, their length kept, so a brace in them is no code', () => {
  const text = 'let a = "{ x }" // }\n/* { */ b';
  const code = codeOnly(text);
  assert.equal(code.length, text.length);
  assert.ok(!code.includes('x') && !code.slice(8).includes('{'));
});

test("SwiftUI: a node's method, its protocols' and View's; one that returns itself does nothing; one nowhere is missing", () => {
  const types = swiftTypes(
    [
      'public struct Chip: View, Tinted {',
      '  public func tint(_ v: Tone) -> Self { var c = self; c.tone = v; return c }',
      '  public func hue(_ v: Hue) -> Self { self }',
      '  public var body: some View { Text("}") }',
      '}',
      'extension Tinted { public func glow() -> Self { var c = self; c.on = true; return c } }',
      'extension View { public func bloomPadding(_ v: Double) -> some View { padding(v) } }',
    ].join('\n'),
  );
  assert.equal(swiftMethod(types, 'Chip', 'tint'), 'drawn');
  assert.equal(swiftMethod(types, 'Chip', 'hue'), 'noop');
  assert.equal(swiftMethod(types, 'Chip', 'glow'), 'drawn');
  assert.equal(swiftMethod(types, 'Chip', 'bloomPadding'), 'drawn');
  assert.equal(swiftMethod(types, 'Chip', 'size'), 'missing');
  assert.equal(
    swiftVerdict(types, 'Chip', 'Chip("x")\n    .size(.md)', 'Chip("x")'),
    "BloomUI's `Chip` has no `size`",
  );
  assert.equal(swiftVerdict(types, 'Chip', 'Chip("x")\n    .id(1)', 'Chip("x")'), null);
  assert.equal(swiftVerdict(types, 'Rating', 'Rating(1)\n    .size(.md)', 'Rating(1)'), 'node');
  assert.equal(
    swiftVerdict(types, 'Chip', 'Chip("x")', 'Chip("x")'),
    'the SwiftUI backend writes nothing for it',
  );
});

test('Compose: a parameter read, one marked unused or never read, one not taken; a Modifier extension that returns itself', () => {
  const functions = kotlinFunctions(
    [
      '@Composable fun Chip(',
      '  label: String,',
      '  tint: Tone? = null,',
      '  @Suppress("UNUSED_PARAMETER") hue: Hue? = null,',
      '  size: Size = Size.md,',
      '  modifier: Modifier = Modifier,',
      ') {',
      '  Button(label, tint = tint, modifier = modifier)',
      '}',
      'fun Modifier.bloomCursor(c: String): Modifier = this',
      'fun Modifier.bloomOpacity(o: Double): Modifier = this.alpha(o.toFloat())',
    ].join('\n'),
  );
  assert.equal(kotlinParam(functions, 'Chip', 'tint'), 'drawn');
  assert.equal(kotlinParam(functions, 'Chip', 'hue'), 'unused');
  assert.equal(kotlinParam(functions, 'Chip', 'size'), 'unused');
  assert.equal(kotlinParam(functions, 'Chip', 'shape'), 'missing');
  assert.deepEqual(
    [...namedArguments('Chip("x", tint = Tone.accent, modifier = Modifier.pad(x = 1))').keys()],
    ['Chip|tint', 'Chip|modifier', 'pad|x'],
  );
  const bare = 'VStack(modifier = modifier) { Chip("x") }';
  assert.equal(kotlinVerdict(functions, bare, bare), 'the Compose backend writes nothing for it');
  assert.equal(
    kotlinVerdict(functions, 'VStack(modifier = modifier) { Chip("x", tint = t) }', bare),
    null,
  );
  assert.equal(
    kotlinVerdict(functions, 'VStack(modifier = modifier) { Chip("x", hue = h) }', bare),
    "the runtime's `Chip` never reads `hue`",
  );
  assert.equal(
    kotlinVerdict(functions, 'VStack(modifier = modifier.bloomCursor("p")) { Chip("x") }', bare),
    '`Modifier.bloomCursor` returns itself',
  );
  assert.equal(
    kotlinVerdict(functions, 'VStack(modifier = modifier.bloomOpacity(0.5)) { Chip("x") }', bare),
    null,
  );
});
