/**
 * Measures what each platform draws of every modifier of the spec (`compiler/spec/language.json`), by compiling a call of
 * each: a universal modifier on a stack, and each node's own modifiers on each of its constructors. `measure` is what
 * `scripts/check-modifier-coverage.mjs --measure` holds to the allowlist (CI's language job, which builds the compiler).
 *
 * A probe is a view of a package that builds for the three platforms: a constructor with the least it needs and one
 * modifier, inside a stack (a screen's chrome on the root view, a sheet, dialog, popover or top toolbar where it is
 * presented). Each constructor is probed alone too, and what its bare probe reports is the node's, not the modifier's.
 * The modifier is not drawn on a platform when:
 *
 * - the checker refuses the call (`bloom check`): no app can write it (a margin, a position, a z-index, a modifier of a
 *   node that is no view);
 * - **web**: the DOM renderer reports it (B0960), or, run in jsdom over `runtime/web/src`, the node's own handler for it is
 *   `() => {}` or the runtime says it does nothing on that node (`warnUnused`);
 * - **android**: the Compose backend reports it (`bloom check --platform android`), writes nothing for it (the Kotlin is
 *   the bare probe's), writes a parameter the runtime's composable does not use or does not take, or a `Modifier`
 *   extension that returns itself;
 * - **ios**: the SwiftUI backend reports it, writes nothing for it, or writes a method BloomUI's SwiftUI runtime does not
 *   declare on that node (nor on `View` or a protocol it conforms to), declares as `{ self }`, or declares as setting a field of a
 *   copy that nothing reads (`var c = self; c.looping = true; return c`, `looping` read nowhere).
 * - a token-valued call is probed with a second token too, and a platform that draws either draws the pair: a backend writes
 *   nothing for its default (`.presentation(.floating)`).
 *
 * A node a platform does not draw at all is node coverage's (`scripts/check-node-coverage.mjs`): its modifiers are
 * recorded as `node` there, not as gaps of their own.
 *
 * The binaries are `$BLOOM_BIN_DIR` (default `$CARGO_TARGET_DIR/debug`, else `target/debug`); the web runs under `bun`.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenSetsOf } from '../compiler/scripts/token-sets.mjs';

export const PLATFORMS = ['web', 'android', 'ios'];
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

// ---- the probes -------------------------------------------------------------------------------------------------

/** `2xl` → `xxl`, `caption-1` → `caption1`: a token's Swift name (`compiler/scripts/generate-swift-tokens.mjs`'s). */
export function swiftName(token) {
  let name = token.replace(/^(\d)x([ls])(?![a-z0-9])/, (_, n, end) => 'x'.repeat(Number(n)) + end);
  name = name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
  return /^[a-z][A-Za-z0-9]*$/.test(name) ? name : null;
}

/** What a probe's arguments are written with, by the Bloom type the signature names. */
const BY_TYPE = {
  Bool: 'true',
  String: '"x"',
  Double: '1',
  Int: '1',
  View: 'Text("x")',
  '() -> View': '{ Text("x") }',
  '() -> Bool': '{ true }',
  'Binding<Bool>': '$flag',
  'Binding<String>': '$text',
  'Binding<Double>': '$number',
  'Binding<Any>': '$flag',
  'Binding<String?>': '$maybeText',
  '[String]': '["x"]',
  '[Double]': '[1]',
  Glyph: '.close',
  Namespace: 'ns',
};

/**
 * The calls written out where the spec's types do not say enough (a presentation's view, a closure that builds a variant, a
 * value a rule asks to be computed): by modifier, and by `Constructor.modifier` where one node's differs.
 */
export const CALLS = {
  seed: '.seed(colour)',
  secondarySeed: '.secondarySeed(colour)',
  tertiarySeed: '.tertiarySeed(colour)',
  onPress: '.onPress { }',
  when: '.when(.md) { v in v.padding(.sm) }',
  alert: '.alert($flag, Alert("x"))',
  dialog: '.dialog($flag, Dialog { Text("x") })',
  popover: '.popover($flag, Popover { Text("x") })',
  confirmationDialog: '.confirmationDialog($flag, ConfirmationDialog("x"))',
  fullScreenCover:
    '.fullScreenCover($flag, Gallery([GalleryMedia(uri: "https://example.com/a.jpg")]))',
  environment: '.environment(probeKey, "x")',
  scrollLinked: '.scrollLinked(over: 0...120, scale: 0.5)',
  offset: '.offset(x: number)',
  contentView: '.contentView { v in v.padding("horizontal", "lg") }',
  scrollEdge: '.topToolbar(TopToolbar("x")).scrollEdge(.soft)',
  // A line's style is the view's own `.border`'s: alone it draws nothing on any platform.
  borderStyle: '.border(.border).borderStyle(.dashed)',
  // The point a scale or a turn is about: alone it moves nothing on any platform.
  anchor: '.scale(.swell).anchor(.bottomTrailing)',
  rotation3DEffect: '.rotation3DEffect(.degrees(10), axis: (x: 0, y: 1, z: 0))',
  drag: '.drag { d in }',
  onPinchBegan: '.onPinchBegan { p in }',
  pinch: '.pinch { p in }',
  refreshable: '.refreshable({ refreshing: flag, onRefresh: { } })',
  presentationDetents: '.presentationDetents([.medium, .large])',
  topToolbar: '.topToolbar(TopToolbar("x"))',
  keyboardShortcut: '.keyboardShortcut("k") { }',
  badge: '.badge(Badge("1"))',
  headingLevel: '.headingLevel(1)',
  glyphBadge: '.glyphBadge(TabBadge.dot)',
  segments: '.segments([1], ["primary"])',
  colorScale: '.colorScale(["primary"])',
  stickyIndices: '.stickyIndices([0])',
  sourceAnchors: '.sourceAnchors(["x"])',
  'TopToolbar.scrollEdge': '.scrollEdge(.soft)',
  'BottomToolbar.scrollEdge': '.scrollEdge(.soft)',
  'VirtualList.scrollPosition': '.scrollPosition(id: $maybeText)',
  'PhoneInput.labels': '.labels({ phoneNumber: "x" })',
  'DatePicker.labels': '.labels({ cancel: "x" })',
  'Video.labels': '.labels({ play: "x" })',
  'Section.selection': '.selection($text)',
  'PhoneInput.countries': '.countries([{ iso2: "US", name: "United States", dial: "1" }])',
};

/** Constructors written out where their signature's kinds do not say enough. */
export const CONSTRUCTORS = {
  AvatarGroup: 'AvatarGroup(["https://example.com/a.jpg"])',
  SettingsSelect: 'SettingsSelect("x", $text, [{ value: "a", label: "A" }])',
  SuggestionList: 'SuggestionList("mention", [], { loading: false })',
  PowerSelector: 'PowerSelector($number, ["a"], "x", { })',
  DetentTrack: 'DetentTrack($number, ["a"])',
  LinearGradient: 'LinearGradient(colors: [.primary], startPoint: .top, endPoint: .bottom)',
  EdgeScrim: 'EdgeScrim(.bottom)',
  AgentAvatar: 'AgentAvatar({ preset: "blue_beret" })',
  AgentAvatarSelection: 'AgentAvatarSelection({ preset: "purple_heart" }, $flag, "x")',
  SuggestionStack: 'SuggestionStack(["x"], { restorationKey: "x" })',
  AiChatShell: 'AiChatShell(Text("x"), { sidebar: Text("x") })',
  SubscriptionPlans: 'SubscriptionPlans($text, { productName: "x" })',
  SVGIcon: 'SVGIcon("M0,0 L10,0 L10,10 Z", "0 0 10 11")',
  TabContent: 'TabContent(of: "x") { tab in Text("x") }',
  Tab: 'Tab(route: "x", title: "x", icon: "close")',
  // A menu's section of choices, as a menu writes one.
  Section: 'Section { Item("a").tag("a") }',
};

/** A node drawn only where it is presented: probed there. */
const PRESENTED = {
  BottomSheet: (v) => `Text("x").sheet(flag, { ${v} })`,
  Dialog: (v) => `Text("x").dialog($flag, ${v})`,
  Popover: (v) => `Text("x").popover($flag, ${v})`,
  TopToolbar: (v) => `Text("x").topToolbar(${v})`,
};
/**
 * The modifiers that present their node themselves and end its chain (`Dialog(…).presented($open)`): probed as an app writes them, in a
 * stack, never inside the presentation that already binds it (`.dialog($flag, Dialog {…}.presented($flag))` says the binding twice, and
 * a backend that reads it once writes the bare probe's code).
 */
const SELF_PRESENTED = new Set(['Dialog.presented']);
/** Nodes that are a screen's own (its bars, its shell): never inside another view. */
const NO_PARENT = new Set(['BottomBar', 'BottomToolbar', 'AppLayout']);

const CONSTRUCTOR_ARGS = {
  string: '"x"',
  number: '1',
  boolean: 'true',
  binding: '$flag',
  view: 'Text("x")',
  label: '"x"',
  icon: '.close',
  value: '"x"',
  action: '{ }',
};
const PLAIN = { view: 'Text("x")', number: '1', boolean: 'true', string: '"x"' };

/** The probes' writer over a spec and the modifiers' signature names (`compiler/spec/modifier-signatures.json`). */
export function prober(spec, names) {
  const sets = tokenSetsOf(spec);
  /** A token of `set` by its Swift name; `alt` another one (the last), where a backend writes nothing for its default. */
  const token = (set, alt = false) => {
    const tokens = sets[set] ?? spec.enums?.[set];
    if (!Array.isArray(tokens) || tokens.length === 0) return null;
    const named = tokens.map(swiftName).filter((s) => s && s !== 'none');
    if (named.length === 0) return JSON.stringify(tokens[alt ? tokens.length - 1 : 0]);
    return `.${named[alt ? named.length - 1 : 0]}`;
  };
  const closure = (type) => {
    const m = /^\(?\((.*)\) (?:async )?-> (\w+)\)?\??$/.exec(type);
    if (!m) return null;
    const count = m[1].trim() === '' ? 0 : m[1].split(',').length;
    const head = count === 0 ? '' : `${Array(count).fill('_').join(', ')} in `;
    const body = { Void: '', Bool: 'true', String: '"x"', View: 'Text("x")' }[m[2]];
    return body === undefined ? '{ }' : `{ ${head}${body} }`;
  };
  const ofType = (type) => {
    const bare = type.replace(/\?$/, '');
    if (BY_TYPE[bare]) return BY_TYPE[bare];
    const c = closure(type);
    if (c) return c;
    const set = bare[0].toLowerCase() + bare.slice(1);
    return sets[set] ? token(set) : '"x"';
  };
  /** `.modifier(…)` on a constructor of `kind` (`null`: a universal one). */
  const call = (modifier, kind, ctor, alt = false) => {
    const written = CALLS[`${ctor}.${modifier}`] ?? CALLS[modifier];
    if (written) return written;
    const node = kind ? spec.nodes[kind] : null;
    const kinds = node?.params?.[modifier] ?? spec.modifiers[modifier] ?? [];
    const entry = Array.isArray(names[modifier]) ? names[modifier] : [];
    const parts = kinds.map((k, i) => {
      const optional = k.endsWith('?');
      let name = k.replace(/\?$/, '');
      if (
        i === 0 &&
        typeof node?.[modifier] === 'string' &&
        (sets[node[modifier]] || spec.enums?.[node[modifier]])
      )
        name = node[modifier];
      if (i === 0 && modifier === 'density' && node?.densities)
        return { optional, value: `.${node.densities[alt ? node.densities.length - 1 : 0]}` };
      if (name === 'children') return { optional, builder: true };
      const listed = /^\[(.*)\]$/.exec(name);
      const object = spec.objects?.[listed ? listed[1] : name];
      if (object?.fields) {
        const fields = Object.entries(object.fields).filter(([, t]) => !t.endsWith('?'));
        const record = `{ ${fields.map(([f, t]) => `${f}: ${PLAIN[t] ?? token(t) ?? '"x"'}`).join(', ')} }`;
        return { optional, value: listed ? `[${record}]` : record };
      }
      if (object?.keys) {
        return {
          optional,
          value: `${object.keys[0]}: ${object.tokens === 'value' ? '1' : token(object.tokens, alt)}`,
        };
      }
      if (PLAIN[name]) return { optional, value: PLAIN[name] };
      if (sets[name]) return { optional, value: token(name, alt) };
      const typed = (entry[i] ?? '').split(':').slice(1).join(':').trim();
      return { optional, value: typed ? ofType(typed) : '"x"' };
    });
    // The optional parameters after the last one given are left out.
    let last = parts.length - 1;
    while (last >= 0 && parts[last].optional && !parts[last].builder) last--;
    const args = parts
      .slice(0, last + 1)
      .filter((p) => !p.builder)
      .map((p) => p.value);
    const trailing = parts.some((p) => p.builder && !p.optional) ? ' { Text("x") }' : '';
    return args.length === 0 && trailing
      ? `.${modifier}${trailing}`
      : `.${modifier}(${args.join(', ')})${trailing}`;
  };
  const construct = (ctor) => {
    if (CONSTRUCTORS[ctor]) return CONSTRUCTORS[ctor];
    const args = [];
    let trailing = '';
    for (const p of spec.signatures[ctor] ?? ['...children']) {
      if (p.endsWith('?')) break;
      if (p === '...children') {
        trailing = ' { Text("x") }';
        break;
      }
      if (p === '...text') {
        args.push('"x"');
        break;
      }
      args.push(CONSTRUCTOR_ARGS[p] ?? token(p) ?? '"x"');
    }
    return args.length === 0 && trailing
      ? `${ctor}${trailing}`
      : `${ctor}(${args.join(', ')})${trailing}`;
  };
  return { call, construct };
}

/** Every probe: `{ id, node, kind, modifier }` (`modifier` null for a constructor alone; `id` is `*.m` for a universal one). */
/**
 * The modifiers that act on a view's press: probed on a view that has one (`.onPress { }`), beside a bare probe that has it too.
 * On a view with no press they reach nothing on any platform (the web's press fade and hit area are a pressable's).
 */
export const PRESS = new Set(['pressFade', 'hint', 'hitSlop']);
const PRESSED = '.onPress { }';
// A drag option configures the recognizer. Compare against the same drag
// without the option, so merely emitting the recognizer cannot pass a probe.
const DRAG_OPTIONS = new Set(['mouseDrags', 'dragFromScrollTop']);
const DRAGGING = '.drag(.vertical) { d in }';

/**
 * Every probe: `{ id, node, kind, modifier, host }` (`modifier` null for a constructor alone; `id` is `*.m` for a universal one;
 * `host` what the view carries besides, and its bare probe carries it too).
 */
export function probeCases(spec) {
  const cases = [];
  const bare = new Set();
  const add = (node, kind, modifier, id) => {
    const host = PRESS.has(modifier) ? PRESSED : DRAG_OPTIONS.has(modifier) ? DRAGGING : '';
    if (!bare.has(`${node}|${host}`)) {
      bare.add(`${node}|${host}`);
      const suffix = host === PRESSED ? '+press' : host === DRAGGING ? '+drag' : '';
      cases.push({ id: `${node}.${suffix}`, node, kind, modifier: null, host });
    }
    if (modifier) cases.push({ id, node, kind, modifier, host });
  };
  for (const m of spec.universal) add('VStack', null, m, `*.${m}`);
  for (const [kind, entry] of Object.entries(spec.nodes)) {
    if (typeof entry !== 'object' || entry === null || !entry.constructors) continue;
    for (const ctor of entry.constructors) {
      add(ctor, kind, null);
      for (const m of entry.modifiers ?? []) add(ctor, kind, m, `${ctor}.${m}`);
    }
  }
  return cases;
}

export function probeBody(spec, write, c) {
  const ctor = `${write.construct(c.node)}${c.host ?? ''}`;
  const call = c.modifier ? write.call(c.modifier, c.kind, c.node, c.alt) : '';
  if (PRESENTED[c.node] && !SELF_PRESENTED.has(`${c.node}.${c.modifier}`))
    return [`    ${PRESENTED[c.node](`${ctor}${call}`)}`];
  // A screen's chrome is its root view's; anything else is in a parent, as a view is in an app (a stack's `grow`).
  const screen =
    c.modifier && (spec.modifierCategories?.universal?.screen ?? []).includes(c.modifier);
  const lines = [`    ${ctor}`, ...(call ? [`      ${call}`] : [])];
  return screen || NO_PARENT.has(c.node)
    ? lines
    : ['    VStack {', ...lines.map((l) => `  ${l}`), '    }'];
}

/** Writes the probe package of `cases` into `dir`; each case gets `probe` (its view's number), `file`, `start` and `end`. */
export function writeProbes(spec, names, cases, dir) {
  const write = prober(spec, names);
  rmSync(dir, { recursive: true, force: true });
  const sources = join(dir, 'Sources/Probe');
  mkdirSync(sources, { recursive: true });
  writeFileSync(
    join(dir, 'Package.bloom'),
    'let package = Package(\n  name: "Probe",\n  platforms: [.iOS(17), .android(26), .web],\n  targets: [.app("Probe")]\n)\n',
  );
  writeFileSync(
    join(sources, 'Key.bloom'),
    'let probeKey = EnvironmentKey("probe", default: "x")\n',
  );
  let lines = [];
  let file = 0;
  const flush = () => {
    if (lines.length) writeFileSync(join(sources, `P${file}.bloom`), `${lines.join('\n')}\n`);
    file++;
    lines = [];
  };
  cases.forEach((c, i) => {
    if (lines.length > 2000) flush();
    c.probe = i;
    c.file = `Sources/Probe/P${file}.bloom`;
    c.start = lines.length + 1;
    lines.push(
      `struct Probe${i}: View {`,
      '  @State var flag = false',
      '  @State var text = ""',
      '  @State var number = 0.0',
      // A seed is computed (a literal colour is B0509).
      '  @State var colour = "#" + "3366ff"',
      '  @State var maybeText: String? = none',
      '  @Namespace var ns',
      '  var body: some View {',
      ...probeBody(spec, write, c),
      '  }',
      '}',
    );
    c.end = lines.length;
  });
  flush();
}

// ---- what the compiler says -------------------------------------------------------------------------------------------

/**
 * The problems of a `bloom check` run, each with the case whose view it is in: `{ id, platform, message }`. The checker's
 * and the DOM's are rendered diagnostics (`error[B0960]: … --> file:line:col`); the native backends' are `file:line:col:
 * kotlin-compose: …` and `… swiftui: …`.
 */
export function readReports(text, cases) {
  const byFile = new Map();
  for (const c of cases) {
    if (!byFile.has(c.file)) byFile.set(c.file, []);
    byFile.get(c.file).push(c);
  }
  const at = (file, line) => (byFile.get(file) ?? []).find((c) => line >= c.start && line <= c.end);
  const out = [];
  for (const m of text.matchAll(/^error\[(\w+)\]: (.*)\n\s*--> (\S+?):(\d+):\d+/gm)) {
    const c = at(m[3].replace(/^.*?(Sources\/Probe\/)/, '$1'), Number(m[4]));
    // The checker's own codes (any platform) and the DOM renderer's (B0960, B0961).
    const platform = m[1] === 'B0960' || m[1] === 'B0961' ? 'web' : 'check';
    out.push({ id: c?.id ?? null, platform, message: m[2] });
  }
  for (const m of text.matchAll(
    /^\S*?(Sources\/Probe\/P\d+\.bloom):(\d+):\d+: (kotlin-compose|swiftui): (.*)$/gm,
  )) {
    const c = at(m[1], Number(m[2]));
    out.push({
      id: c?.id ?? null,
      platform: m[3] === 'kotlin-compose' ? 'android' : 'ios',
      message: m[4],
    });
  }
  return out;
}

// ---- the runtimes' sources ------------------------------------------------------------------------------------------

/** `text` with its comments and its strings' contents blanked (the same length), so braces and names are code only. */
export function codeOnly(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      const end = text.indexOf('\n', i);
      const stop = end < 0 ? text.length : end;
      out += ' '.repeat(stop - i);
      i = stop;
    } else if (c === '/' && n === '*') {
      let depth = 1;
      let j = i + 2;
      while (j < text.length && depth > 0) {
        if (text[j] === '/' && text[j + 1] === '*') {
          depth++;
          j += 2;
        } else if (text[j] === '*' && text[j + 1] === '/') {
          depth--;
          j += 2;
        } else j++;
      }
      out += text.slice(i, j).replace(/[^\n]/g, ' ');
      i = j;
    } else if (c === '"') {
      const close = text.startsWith('"""', i) ? '"""' : '"';
      let j = i + close.length;
      while (j < text.length && !text.startsWith(close, j)) {
        if (text[j] === '\\') j++;
        else if (close === '"' && text[j] === '\n') break;
        j++;
      }
      j = Math.min(text.length, j + close.length);
      out += `"${text.slice(i + 1, j - 1).replace(/[^\n]/g, ' ')}"`;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** The index of the `}` that closes the `{` at `open`. */
function closing(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) return i;
  }
  return code.length;
}

/** The methods a Swift type body declares at its own level: name → each overload's `{ noop }` (its body is `self`). */
function swiftMethods(body) {
  const methods = new Map();
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && body.startsWith('func ', i) && (i === 0 || /\W/.test(body[i - 1]))) {
      const m = /^func\s+`?(\w+)`?/.exec(body.slice(i));
      if (!m) continue;
      let parens = 0;
      let open = -1;
      for (let j = i + m[0].length; j < body.length; j++) {
        const d = body[j];
        if (d === '(' || d === '[') parens++;
        else if (d === ')' || d === ']') parens--;
        else if (d === '{' && parens === 0) {
          open = j;
          break;
        } else if (
          d === '\n' &&
          parens === 0 &&
          /^\s*(public|func|var|let|@|init|static|private|internal|\})/.test(body.slice(j + 1))
        )
          break;
      }
      let noop = false;
      let sets = [];
      if (open >= 0) {
        const close = closing(body, open);
        const inner = body.slice(open + 1, close).trim();
        noop = inner === 'self' || inner === 'return self';
        // A copy with fields set and returned (`var c = self; c.tone = value; return c`): the fields it sets, which the type must
        // read somewhere for the method to draw anything.
        const copy = /^var\s+(\w+)\s*=\s*self\b/.exec(inner)?.[1];
        if (copy && new RegExp(`\\breturn\\s+${copy}\\s*$`).test(inner))
          sets = [...inner.matchAll(new RegExp(`\\b${copy}\\.(\\w+)\\s*=(?!=)`, 'g'))].map(
            (x) => x[1],
          );
        i = close;
      }
      if (!methods.has(m[1])) methods.set(m[1], []);
      methods.get(m[1]).push({ noop, sets });
    }
  }
  return methods;
}

/** Top-level Swift types and extensions. A type inside another type, such as CommandResults.Row,
 * cannot be the constructor named Row in the emitted Swift. The outer type still owns its source. */
export function swiftTypes(text) {
  const code = codeOnly(text);
  const out = [];
  const declaration =
    /\b(struct|class|enum|extension|protocol|actor)\s+([A-Z][\w.]*)(\s*<[^>{]*>)?\s*(:[^{]*)?(\bwhere\b[^{]*)?\{/g;
  let end = -1;
  for (const m of code.matchAll(declaration)) {
    if (m.index < end) continue;
    const open = m.index + m[0].length - 1;
    end = closing(code, open);
    const body = code.slice(open + 1, end);
    const conforms = (m[4] ?? '')
      .slice(1)
      .split(',')
      .map((s) => s.trim().replace(/<.*$/, ''))
      .filter(Boolean);
    out.push({
      kind: m[1],
      name: m[2].split('.').pop(),
      conforms,
      methods: swiftMethods(body),
      code: body,
    });
  }
  return out;
}

/**
 * Type `type`'s method `name` in BloomUI's sources: 'drawn', 'noop' (every overload returns itself as it is), 'unread' (each sets a field of
 * a copy that nothing reads) or 'missing'.
 */
export function swiftMethod(types, type, name) {
  const conforms = new Set(['View']);
  const queue = [type];
  const seen = new Set();
  while (queue.length) {
    const t = queue.pop();
    if (seen.has(t)) continue;
    seen.add(t);
    for (const d of types) {
      if (d.name !== t) continue;
      for (const c of d.conforms) {
        conforms.add(c);
        queue.push(c);
      }
    }
  }
  const found = types
    .filter(
      (d) =>
        d.name === type ||
        ((d.kind === 'extension' || d.kind === 'protocol') && conforms.has(d.name)),
    )
    .flatMap((d) => d.methods.get(name) ?? []);
  if (found.length === 0) return 'missing';
  // A field the type sets and never reads draws nothing: read by its name in the type (its declaration and its setters aside), or
  // as a member anywhere (`field.submitAction?()` in the view that draws it).
  const own = types
    .filter((d) => d.name === type)
    .map((d) => d.code ?? '')
    .join('\n');
  const read = (field) =>
    own
      .replace(new RegExp(`\\b(var|let)\\s+${field}\\b`, 'g'), '')
      .replace(new RegExp(`\\.${field}\\s*=(?!=)`, 'g'), '')
      .search(new RegExp(`\\b${field}\\b`)) >= 0 ||
    types.some((d) => new RegExp(`\\.${field}\\b(?!\\s*=(?!=))`).test(d.code ?? ''));
  if (found.every((f) => f.noop)) return 'noop';
  const unread = (f) => f.noop || (f.sets?.length > 0 && f.sets.every((field) => !read(field)));
  return found.every(unread) ? 'unread' : 'drawn';
}

/**
 * Each top-level `fun [Receiver.]name(…)` of a Kotlin source: `{ receiver, name, params, noop }`, `params` each parameter
 * with whether the function uses it (in its body or a later default; never one marked `@Suppress("UNUSED_PARAMETER")`),
 * `noop` a body that is `this`.
 */
export function kotlinFunctions(text) {
  const code = codeOnly(text);
  const out = [];
  for (const m of code.matchAll(
    /(^|[\s;])fun\s+(?:<[^>]*>\s+)?(?:([A-Z][\w.]*)\.)?`?(\w+)`?\s*\(/g,
  )) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < code.length && depth > 0; i++) {
      const c = code[i];
      if ('([{<'.includes(c)) depth++;
      else if (')]}'.includes(c) || (c === '>' && code[i - 1] !== '-')) depth--;
    }
    const list = code.slice(start, i - 1);
    const raw = text.slice(start, i - 1);
    // The body: `{ … }`, or `= expression` up to the next line that starts a declaration.
    let j = i;
    while (
      j < code.length &&
      code[j] !== '{' &&
      code[j] !== '=' &&
      /[\s:\w<>?.,*()\->@[\]]/.test(code[j])
    )
      j++;
    let body = '';
    if (code[j] === '{') body = code.slice(j + 1, closing(code, j));
    else if (code[j] === '=') {
      const end = code.indexOf('\nfun ', j);
      body = code.slice(j + 1, end < 0 ? code.length : end);
    }
    const params = new Map();
    let level = 0;
    let from = 0;
    const parts = [];
    for (let k = 0; k <= list.length; k++) {
      const c = list[k];
      if (k === list.length || (c === ',' && level === 0)) {
        parts.push([list.slice(from, k), raw.slice(from, k), k]);
        from = k + 1;
      } else if ('([{<'.includes(c)) level++;
      else if (')]}'.includes(c) || (c === '>' && list[k - 1] !== '-')) level--;
    }
    for (const [part, rawPart, end] of parts) {
      const name = part.split(':')[0].trim().split(/\s+/).pop()?.replace(/`/g, '');
      if (!name || !/^\w+$/.test(name)) continue;
      const word = new RegExp(`\\b${name}\\b`);
      const suppressed = /@Suppress\(\s*"UNUSED_PARAMETER"\s*\)/.test(rawPart);
      params.set(name, !suppressed && (word.test(body) || word.test(list.slice(end))));
    }
    const trimmed = body.trim();
    out.push({
      receiver: m[2] ?? null,
      name: m[3],
      params,
      noop: trimmed === 'this' || trimmed === 'return this',
    });
  }
  return out;
}

/** Whether the runtime's `name` uses its parameter `param` in an overload that takes it: 'drawn', 'unused' or 'missing'. */
export function kotlinParam(functions, name, param) {
  const takers = functions.filter(
    (f) => f.receiver === null && f.name === name && f.params.has(param),
  );
  if (takers.length === 0) return 'missing';
  return takers.some((f) => f.params.get(param)) ? 'drawn' : 'unused';
}

/** Each `name = ` argument of a Kotlin body with the function whose call it is in, `Chip|hue`, and how many times. */
export function namedArguments(body) {
  const out = new Map();
  for (const m of body.matchAll(/\b(\w+) = /g)) {
    let depth = 0;
    let fn = '?';
    for (let i = m.index - 1; i >= 0; i--) {
      const c = body[i];
      if (')]}'.includes(c)) depth++;
      else if ('([{'.includes(c)) {
        if (depth === 0) {
          if (c === '(') fn = /([A-Za-z_]\w*)\s*$/.exec(body.slice(0, i))?.[1] ?? '?';
          break;
        }
        depth--;
      }
    }
    const key = `${fn}|${m[1]}`;
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}

/** The keys `a` has more of than `b`. */
const more = (a, b) => [...a].filter(([k, n]) => n > (b.get(k) ?? 0)).map(([k]) => k);
const count = (body, re) => {
  const out = new Map();
  for (const m of body.matchAll(re)) out.set(m[1], (out.get(m[1]) ?? 0) + 1);
  return out;
};

function walk(dir, ext) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

/** The emitted Kotlin of each probe's view, by its number, the probe's own state left out. */
function kotlinBodies(dir) {
  const bodies = new Map();
  for (const file of walk(dir, '.kt')) {
    for (const m of readFileSync(file, 'utf8').matchAll(
      /^fun Probe(\d+)\(modifier: Modifier = Modifier\) \{\n([\s\S]*?)\n\}\n/gm,
    )) {
      const body = m[2]
        .split('\n')
        .filter((l) => !/^\s*(var|val) (flag|text|number|colour|maybeText|ns) /.test(l))
        .join('\n');
      bodies.set(Number(m[1]), body);
    }
  }
  return bodies;
}

/** The emitted Swift of each probe's body, by its number. */
function swiftBodies(dir) {
  const bodies = new Map();
  for (const file of walk(dir, '.swift')) {
    for (const m of readFileSync(file, 'utf8').matchAll(
      /^struct Probe(\d+): View \{\n([\s\S]*?)\n\}\n/gm,
    ))
      bodies.set(Number(m[1]), m[2].split('var body: some View {\n')[1] ?? '');
  }
  return bodies;
}

/** What the Swift backend writes as SwiftUI's own (`swift/view.rs`: `is_effect`, `id`, `accessibilityHidden`, a role's traits, an environment value). */
const SWIFTUI = new Set([
  'id',
  'accessibilityHidden',
  'accessibilityElement',
  'accessibilityAddTraits',
  'environment',
  'modifier',
  'task',
  'onAppear',
  'onDisappear',
  'onChange',
  'onOpenURL',
]);
/** The Swift types the backend writes for a constructor of another name (`check-node-coverage.mjs`'s LOWERED). */
const SWIFT_TYPES = { Item: 'BloomMenuItem', Menu: 'BloomPlatformMenu' };
/** SwiftUI's own views the backend writes (no BloomUI type of their name: every `View` method is theirs). */
const SWIFTUI_VIEWS = new Set([
  'VStack',
  'HStack',
  'ZStack',
  'Spacer',
  'Group',
  'EmptyView',
  'Text',
]);

/** Android's verdict on one probe from its Kotlin and the bare constructor's: `null` when drawn, else why not. */
export function kotlinVerdict(functions, body, bare) {
  if (body === bare) return 'the Compose backend writes nothing for it';
  const verdicts = [];
  for (const key of more(namedArguments(body), namedArguments(bare))) {
    const [fn, param] = key.split('|');
    // A function the runtime does not declare (Compose's, Kotlin's) is the backend's own lowering.
    if (!functions.some((f) => f.receiver === null && f.name === fn)) continue;
    const v = kotlinParam(functions, fn, param);
    verdicts.push(
      v === 'drawn'
        ? null
        : `the runtime's \`${fn}\` ${v === 'unused' ? 'never reads' : 'takes no'} \`${param}\``,
    );
  }
  for (const name of more(count(body, /\.(\w+)\(/g), count(bare, /\.(\w+)\(/g))) {
    const extensions = functions.filter((f) => f.receiver === 'Modifier' && f.name === name);
    if (extensions.length)
      verdicts.push(extensions.every((f) => f.noop) ? `\`Modifier.${name}\` returns itself` : null);
  }
  if (verdicts.length === 0 || verdicts.includes(null)) return null;
  return verdicts.join('; ');
}

/** iOS's verdict on one probe from its Swift and the bare constructor's: `null` when drawn, `'node'` when BloomUI has no such type. */
export function swiftVerdict(types, node, body, bare) {
  const type = SWIFT_TYPES[node] ?? node;
  if (!SWIFTUI_VIEWS.has(type) && !types.some((t) => t.name === type)) return 'node';
  if (body === bare) return 'the SwiftUI backend writes nothing for it';
  const calls = more(count(body, /^\s*\.(\w+)[({ ]/gm), count(bare, /^\s*\.(\w+)[({ ]/gm));
  const wrong = calls
    .filter((name) => !SWIFTUI.has(name))
    .map((name) => [name, swiftMethod(types, type, name)])
    .filter(([, v]) => v !== 'drawn');
  if (wrong.length === 0) return null;
  return wrong
    .map(([name, v]) =>
      v === 'noop'
        ? `\`${type}.${name}\` returns itself`
        : v === 'unread'
          ? `\`${type}.${name}\` sets what nothing reads`
          : `BloomUI's \`${type}\` has no \`${name}\``,
    )
    .join('; ');
}

// ---- the run ----------------------------------------------------------------------------------------------------------

/** A binary of the compiler: absolute, as each is run from the probes' own directory. */
function tool(name) {
  const dir =
    process.env.BLOOM_BIN_DIR ??
    (process.env.CARGO_TARGET_DIR
      ? join(process.env.CARGO_TARGET_DIR, 'debug')
      : join(root, 'target/debug'));
  return resolve(dir, name);
}

function run(command, args, cwd) {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  return { status: r.status, text: `${r.stdout}\n${r.stderr}` };
}

/** The coverage of every modifier of the spec: `{ id: { missing: { platform: why }, node: [platforms] } }`. */
export function measure(spec, names) {
  const stage = mkdtempSync(join(tmpdir(), 'bloom-modifier-coverage-'));
  try {
    const cases = probeCases(spec);
    // A backend writes nothing for a token that is its default (`.presentation(.floating)`): each token-valued call is probed with a
    // second token too, and the pair is drawn on a platform that draws either.
    const write = prober(spec, names);
    for (const c of cases.filter((x) => x.modifier)) {
      if (write.call(c.modifier, c.kind, c.node, true) !== write.call(c.modifier, c.kind, c.node))
        cases.push({ ...c, id: `${c.id}~`, alt: true });
    }
    const result = Object.fromEntries(
      cases.filter((c) => c.modifier).map((c) => [c.id, { missing: {}, node: [] }]),
    );
    const miss = (id, platform, why) => {
      const r = result[id];
      if (r && !r.node.includes(platform) && !r.missing[platform]) r.missing[platform] = why;
    };
    const bareOf = (c) => cases.find((x) => x.node === c.node && !x.modifier && x.host === c.host);
    // 1. What the checker refuses: probed again without it until the package checks.
    let probed = cases;
    for (let round = 0; ; round++) {
      writeProbes(spec, names, probed, join(stage, 'check'));
      const reports = readReports(
        run(tool('bloom'), ['check'], join(stage, 'check')).text,
        probed,
      ).filter((r) => r.platform === 'check');
      if (reports.length === 0) break;
      if (round > 3 || reports.some((r) => !r.id))
        throw new Error(`the probes do not check:\n${JSON.stringify(reports.slice(0, 20))}`);
      const refused = new Set(reports.map((r) => r.id));
      for (const r of reports) {
        // A constructor the checker refuses as a view (a `Tab`, which is a destination's data): its modifiers with it.
        const at = probed.find((c) => c.id === r.id);
        const ids =
          at && !at.modifier
            ? probed.filter((c) => c.node === at.node && c.host === at.host).map((c) => c.id)
            : [r.id];
        for (const id of ids) {
          refused.add(id);
          for (const p of PLATFORMS) miss(id, p, `the checker refuses it: ${r.message}`);
        }
      }
      probed = probed.filter((c) => !refused.has(c.id));
    }
    // 2. What each platform's compiler reports.
    const reports = readReports(
      run(tool('bloom'), ['check', '--platform', 'web,android,ios'], join(stage, 'check')).text,
      probed,
    );
    const said = new Map();
    for (const r of reports) {
      if (!r.id) throw new Error(`a report outside any probe: ${r.message}`);
      const key = `${r.id}|${r.platform}`;
      if (!said.has(key)) said.set(key, new Set());
      said.get(key).add(r.message);
    }
    const quiet = { web: [], android: [], ios: [] };
    for (const c of probed) {
      for (const p of PLATFORMS) {
        const bare = said.get(`${bareOf(c).id}|${p}`);
        if (bare?.size) {
          if (c.modifier) result[c.id].node.push(p);
          continue;
        }
        const own = said.get(`${c.id}|${p}`);
        if (own?.size) miss(c.id, p, [...own][0]);
        else quiet[p].push(c);
      }
    }
    // 3. Android and iOS: the code each backend writes for what it reports nothing for, held to the runtimes.
    const bareQuiet = (p) =>
      quiet[p].filter((c) => c.modifier === null || quiet[p].includes(bareOf(c)));
    const android = bareQuiet('android');
    writeProbes(spec, names, android, join(stage, 'android'));
    let r = run(
      tool('bloom-native'),
      ['emit', '--target', 'kotlin-compose', 'android', '--out', 'kotlin'],
      stage,
    );
    if (r.status !== 0) throw new Error(`bloom-native kotlin-compose:\n${r.text.slice(-2000)}`);
    const functions = walk(join(root, 'runtime/android'), '.kt').flatMap((f) =>
      kotlinFunctions(readFileSync(f, 'utf8')),
    );
    const kotlin = kotlinBodies(join(stage, 'kotlin'));
    for (const c of android.filter((x) => x.modifier)) {
      const why = kotlinVerdict(
        functions,
        kotlin.get(c.probe) ?? '',
        kotlin.get(bareOf(c).probe) ?? '',
      );
      if (why) miss(c.id, 'android', why);
    }
    const ios = bareQuiet('ios');
    writeProbes(spec, names, ios, join(stage, 'ios'));
    r = run(tool('bloom-native'), ['emit', '--target', 'swiftui', 'ios', '--out', 'swift'], stage);
    if (r.status !== 0) throw new Error(`bloom-native swiftui:\n${r.text.slice(-2000)}`);
    const types = walk(join(root, 'runtime/ios/Sources'), '.swift').flatMap((f) =>
      swiftTypes(readFileSync(f, 'utf8')),
    );
    const swift = swiftBodies(join(stage, 'swift'));
    for (const c of ios.filter((x) => x.modifier)) {
      const why = swiftVerdict(
        types,
        c.node,
        swift.get(c.probe) ?? '',
        swift.get(bareOf(c).probe) ?? '',
      );
      if (why === 'node') result[c.id].node.push('ios');
      else if (why) miss(c.id, 'ios', why);
    }
    // 4. The web: the DOM's TypeScript of each probe run in jsdom over the runtime (scripts/modifier-coverage-web.ts).
    const web = bareQuiet('web');
    writeProbes(spec, names, web, join(stage, 'web'));
    r = run(
      tool('bloomc'),
      ['build', 'web', '--out', 'dom', '--platform', 'web', '--lib', '--emit', 'ts'],
      stage,
    );
    if (r.status !== 0) throw new Error(`bloomc build web:\n${r.text.slice(-2000)}`);
    r = run(
      'bun',
      [join(root, 'scripts/modifier-coverage-web.ts'), join(stage, 'dom'), join(stage, 'dom.json')],
      root,
    );
    if (r.status !== 0) throw new Error(`the DOM probes:\n${r.text.slice(-2000)}`);
    const ran = JSON.parse(readFileSync(join(stage, 'dom.json'), 'utf8'));
    for (const c of web.filter((x) => x.modifier)) {
      const it = ran[c.probe];
      const bare = ran[bareOf(c).probe];
      if (!it || !bare) throw new Error(`the DOM probe of ${c.id} did not run`);
      if (bare.error) {
        result[c.id].node.push('web');
        continue;
      }
      if (it.error) miss(c.id, 'web', `the DOM runtime throws: ${it.error}`);
      else if (it.warned.some((w) => w.includes(`.${c.modifier}() does nothing`)))
        miss(c.id, 'web', `the DOM runtime: .${c.modifier}() does nothing on this node`);
      else if (
        it.calls.some((x) => x.name === c.modifier) &&
        it.calls.filter((x) => x.name === c.modifier).every((x) => x.noop)
      )
        miss(c.id, 'web', `the node's own \`${c.modifier}\` is \`() => {}\``);
    }
    for (const id of Object.keys(result).filter((k) => k.endsWith('~'))) {
      const [alt, main] = [result[id], result[id.slice(0, -1)]];
      for (const p of Object.keys(main.missing))
        if (!alt.missing[p] && !alt.node.includes(p)) delete main.missing[p];
      delete result[id];
    }
    for (const v of Object.values(result)) v.node.sort();
    return result;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
