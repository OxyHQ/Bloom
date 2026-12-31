// node --test scripts/test-check-modifier-coverage.mjs: every modifier of the spec is drawn on every platform it means something on,
// but the ones being drawn now (scripts/check-modifier-coverage.mjs), as scripts/probe-modifier-coverage.mjs measures it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkAllowlist, compare, gaps, renderAllowlist } from './check-modifier-coverage.mjs';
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
    ['VStack.', '*.padding', '*.documentTitle', 'Chip.', 'Chip.hue', 'Chip.tint'],
  );
});

test('a modifier that acts on a press is probed on a view that has one, beside a bare probe that has it too', () => {
  const pressed = {
    ...spec,
    universal: ['padding', 'pressFade'],
    modifiers: { ...spec.modifiers, pressFade: ['opacity'] },
  };
  const cases = probeCases(pressed).filter((c) => c.node === 'VStack');
  assert.deepEqual(
    cases.map((c) => [c.id, c.host]),
    [
      ['VStack.', ''],
      ['*.padding', ''],
      ['VStack.+press', '.onPress { }'],
      ['*.pressFade', '.onPress { }'],
    ],
  );
});

test('a gap is a platform the modifier means something on; the spec says where one means nothing (modifierPlatforms)', () => {
  assert.deepEqual(gaps(spec, pairs), [
    { id: 'Chip.hue', missing: ['ios', 'web'], why: pairs['Chip.hue'].missing },
  ]);
});

test("the allowlist without the compiler: its form, an owner and platforms for each entry, its pairs the spec's", () => {
  const listed = {
    $comment: ['who'],
    'Chip.hue': { missing: ['ios', 'web'], owner: 'the iOS agent' },
  };
  assert.deepEqual(checkAllowlist(spec, listed, renderAllowlist(listed)), []);
  // One entry a line, sorted: a hand edit out of order, or across lines, is put back by --format.
  assert.equal(
    renderAllowlist({
      'Chip.tint': { missing: ['web'], owner: 'x' },
      $comment: ['who'],
      'Chip.hue': { missing: ['ios'], owner: 'y' },
    }),
    '{\n  "$comment": [\n    "who"\n  ],\n  "Chip.hue": { "missing": ["ios"], "owner": "y" },\n  "Chip.tint": { "missing": ["web"], "owner": "x" }\n}\n',
  );
  assert.match(
    checkAllowlist(spec, listed, JSON.stringify(listed, null, 2)).join('\n'),
    /is not in its form/,
  );
  const bad = {
    'Chip.hue': { missing: ['ios'], owner: ' ' },
    'Chip.tint': { missing: ['tv'], owner: 'x' },
    'Chip.gone': { missing: ['web'], owner: 'x' },
  };
  const problems = checkAllowlist(spec, bad).join('\n');
  assert.match(problems, /`Chip\.hue` names no owner/);
  assert.match(problems, /`Chip\.tint` lists no platforms/);
  assert.match(problems, /`Chip\.gone` is no longer a modifier of its node/);
  const platforms = { ...spec, modifierPlatforms: { documentTitle: ['tv'], nothing: ['web'] } };
  const said = checkAllowlist(platforms, {}).join('\n');
  assert.match(said, /modifierPlatforms: `documentTitle` lists no platforms/);
  assert.match(said, /`nothing` is no modifier of the spec/);
});

test('the allowlist held to the measure: a gap it does not list fails, an entry drawn now fails; the list only shrinks', () => {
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
    'Chip.hue': { missing: ['ios', 'web', 'android'], owner: 'x' },
    'Chip.tint': { missing: ['web'], owner: 'x' },
  };
  const problems = compare(rows, listed, pairs).join('\n');
  assert.match(problems, /`Chip\.hue` is drawn on android now/);
  assert.match(problems, /`Chip\.tint` is drawn on every platform now/);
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
  // A modifier that presents its node itself is written as an app writes it, never inside the presentation that binds it already.
  assert.deepEqual(
    probeBody(real, write, {
      id: 'Dialog.presented',
      node: 'Dialog',
      kind: 'dialog',
      modifier: 'presented',
    }),
    ['    VStack {', '      Dialog { Text("x") }', '        .presented($flag)', '    }'],
  );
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

test('SwiftUI: a nested row model is not the standalone Row node', () => {
  const types = swiftTypes(
    'struct Commands { struct Row: Identifiable { let id: String } }\n' +
      'public struct ListItem: View { public func density(_ v: Density) -> Self { apply(v) } }',
  );
  assert.equal(swiftVerdict(types, 'Row', 'Row()\n  .density(.compact)', 'Row()'), 'node');
  assert.equal(swiftMethod(types, 'ListItem', 'density'), 'drawn');
});

test("SwiftUI: a node's method, its protocols' and View's; one that returns itself or sets what nothing reads does nothing; one nowhere is missing", () => {
  const types = swiftTypes(
    [
      'public struct Chip: View, Tinted {',
      '  public func tint(_ v: Tone) -> Self { var c = self; c.tone = v; return c }',
      '  public func hue(_ v: Hue) -> Self { self }',
      '  public func loop() -> Self { var c = self; c.looping = true; return c }',
      '  var looping = false',
      '  public var body: some View { Text("}").foregroundStyle(tone) }',
      '}',
      'extension Tinted { public func glow() -> Self { var c = self; c.on = true; return c } }',
      'struct Halo: View { let chip: Chip; var body: some View { Circle().opacity(chip.on ? 1 : 0) } }',
      'extension View { public func bloomPadding(_ v: Double) -> some View { padding(v) } }',
    ].join('\n'),
  );
  assert.equal(swiftMethod(types, 'Chip', 'tint'), 'drawn');
  assert.equal(swiftMethod(types, 'Chip', 'hue'), 'noop');
  assert.equal(swiftMethod(types, 'Chip', 'loop'), 'unread');
  assert.equal(
    swiftVerdict(types, 'Chip', 'Chip("x")\n    .loop()', 'Chip("x")'),
    '`Chip.loop` sets what nothing reads',
  );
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
