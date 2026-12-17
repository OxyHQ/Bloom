#!/usr/bin/env node

/**
 * Fails when a node of the spec (`compiler/spec/language.json`) has no implementation on a platform:
 * every node is part of the language on the web, Android and iOS, and before this check an app
 * found the gap only at port time (B0960 "the DOM renderer does not draw X yet", a Kotlin "the `X`
 * node" report, or an Xcode build that names a type BloomUI's SwiftUI runtime never declared).
 *
 * A constructor is drawn on a platform when:
 * - **web**: the DOM emitter's `NODES` (`compiler/crates/lang/src/emit/dom.rs`) lists it;
 * - **android**: the Compose backend's `NODES` (`compiler/crates/native/src/kotlin.rs`) lists it;
 * - **ios**: BloomUI's SwiftUI runtime (`runtime/ios/Sources`) declares it public at a file's top level (a struct, a function
 *   or a type alias of that name; never a class, an enum or a nested member), the Swift backend's calls going to it by name;
 * - **any**: a public `View` of BloomUI (`ui/Sources`, `ui/social/Sources`) or the standard library (`stdlib/`) has its
 *   name, in the file the platform reads (`X.web.bloom`, `X.native.bloom`, `X.android.bloom`,
 *   `X.ios.bloom` before `X.bloom`, as `bloom_lang::modules::for_platform` chooses);
 * - or one of `LOWERED`'s entries says the backend lowers it by name in its own code (a
 *   presentation's argument, a SwiftUI view of its own). Each names the file and the text that does
 *   it, and the check fails when that text is gone, so the table cannot outlive the code.
 *
 * What is not drawn must be in `scripts/node-coverage-allowlist.json`, each node with the platforms
 * it lacks and who is porting it now (`owner`, and the pull request once there is one). It fails
 * too when an entry is stale (the node drawn there now, or gone from the spec): the list only
 * shrinks. A node no one ports leaves the spec instead. The file is written one entry per line, in alphabetical
 * order (`allowlistText`, `--format` writes it so), so two pull requests that each take out or add an entry touch
 * different lines: an entry was four lines, and the `},` between two neighbours put every pair of changes in conflict.
 *
 * Usage: node scripts/check-node-coverage.mjs           # the check (CI: `bun run validate:repo`)
 *        node scripts/check-node-coverage.mjs --report  # each undrawn node and the platforms it lacks
 *        node scripts/check-node-coverage.mjs --json    # the same as JSON
 *        node scripts/check-node-coverage.mjs --format  # rewrites the allowlist one entry per line, sorted
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLATFORMS = ['web', 'android', 'ios'];

/**
 * Constructors a backend lowers by name outside its `NODES` table (or, on iOS, to a view that is
 * not of the same name). Each is checked against the code that does it.
 */
export const LOWERED = [
  // The web: `List` is BloomUI's `VirtualList` (`bloomui.rs`), and a `TabView`'s `Tab` is read by its navigation.
  { platform: 'web', node: 'List', file: 'compiler/crates/lang/src/bloomui.rs', text: '"List" =>' },
  { platform: 'web', node: 'Tab', file: 'compiler/crates/lang/src/emit.rs', text: 'name == "Tab"' },
  // The web: `TabContent` is the standard library's function over the navigator (`navigationTabContent`), no view struct.
  {
    platform: 'web',
    node: 'TabContent',
    file: 'stdlib/Bloom/Navigation.bloom',
    text: 'public func TabContent<R>(of route: R, content: (R) -> View) -> View',
  },
  // Android: the presentations and the chrome, each lowered from where it is written (`.sheet`, `.dialog`, `.bottomToolbar`).
  {
    platform: 'android',
    node: 'TopToolbar',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: '*n == "TopToolbar"',
  },
  {
    platform: 'android',
    node: 'BottomBar',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'chain.name == "BottomBar"',
  },
  {
    platform: 'android',
    node: 'BottomSheet',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'chain.name == "BottomSheet"',
  },
  {
    platform: 'android',
    node: 'Dialog',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'chain.name == "Dialog"',
  },
  {
    platform: 'android',
    node: 'Popover',
    file: 'compiler/crates/native/src/sheet.rs',
    text: '"Popover"',
  },
  {
    platform: 'android',
    node: 'Gallery',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'c.name == "Gallery"',
  },
  {
    platform: 'android',
    node: 'InlineMarkdown',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'c.name == "InlineMarkdown"',
  },
  {
    platform: 'android',
    node: 'Group',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'let group = chain.name == "Group"',
  },
  // Android: a `Tab` is the runtime's value the stack and the shell read (`tabs: [Tab]`), and `TabContent` the runtime's composable;
  // `Navigation` is a module the Compose runtime declares, never compiled from its `.bloom`.
  {
    platform: 'android',
    node: 'Tab',
    file: 'runtime/android/so/oxy/bloom/ui/Navigation.kt',
    text: 'class Tab<out T>(',
  },
  {
    platform: 'android',
    node: 'TabContent',
    file: 'runtime/android/so/oxy/bloom/ui/Navigation.kt',
    text: 'fun <T : Any> TabContent(of: T, content: @Composable (T) -> Unit)',
  },
  // Android: the one compiled composer (`portable_composer`), a view handed in, and a hover card's trigger (a touch screen has no hover).
  {
    platform: 'android',
    node: 'Composer',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'matches!(chain.name, "Composer" | "ChatComposer")',
  },
  {
    platform: 'android',
    node: 'ChatComposer',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'matches!(chain.name, "Composer" | "ChatComposer")',
  },
  {
    platform: 'android',
    node: 'Embed',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'if chain.name == "Embed"',
  },
  {
    platform: 'android',
    node: 'HoverCard',
    file: 'compiler/crates/native/src/kotlin.rs',
    text: 'if chain.name == "HoverCard"',
  },
  // iOS: SwiftUI's own views, and the Swift backend's own lowerings (`BloomPlatformMenu`, `BloomMenuItem`).
  {
    platform: 'ios',
    node: 'Spacer',
    file: 'compiler/crates/native/src/swift/nodes.rs',
    text: '"Spacer"',
  },
  {
    platform: 'ios',
    node: 'Group',
    file: 'compiler/crates/native/src/swift/nodes.rs',
    text: '"Group"',
  },
  {
    platform: 'ios',
    node: 'EmptyView',
    file: 'compiler/crates/native/src/swift/stmt.rs',
    text: '"EmptyView()"',
  },
  {
    platform: 'ios',
    node: 'Menu',
    file: 'compiler/crates/native/src/swift/view.rs',
    text: 'if name == "Menu"',
  },
  {
    platform: 'ios',
    node: 'Item',
    file: 'runtime/ios/Sources/BloomUI/Nodes/Menus.swift',
    text: 'BloomMenuItem',
  },
  {
    platform: 'ios',
    node: 'Shape',
    file: 'compiler/crates/native/src/swift/view.rs',
    text: '"Shape"',
  },
  {
    platform: 'ios',
    node: 'PowerSelector',
    file: 'compiler/crates/native/src/swift/view.rs',
    text: 'if name == "PowerSelector"',
  },
  // SwiftUI's own `List`, its rows a builder (`nodes.rs`'s spellings that are no spec constructor of their own).
  {
    platform: 'ios',
    node: 'List',
    file: 'compiler/crates/native/src/swift/nodes.rs',
    text: '"List",',
  },
];

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (file) => readFileSync(join(root, file), 'utf8');

/** Every file under `dir` (relative to the root) ending in `ext`. */
function walk(dir, ext) {
  const out = [];
  const visit = (at) => {
    for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.name.endsWith(ext)) out.push(path);
    }
  };
  visit(dir);
  return out.sort();
}

/** The quoted names of a Rust `&[&str]` table that starts with `start`, comments left out. */
export function rustTable(text, start) {
  const at = text.indexOf(start);
  if (at < 0) throw new Error(`no table \`${start}\``);
  const body = text.slice(at + start.length, text.indexOf('];', at)).replace(/\/\/[^\n]*/g, '');
  return new Set([...body.matchAll(/"([A-Za-z0-9_]+)"/g)].map((m) => m[1]));
}

/** The spec's constructors: `{ node, kind }` (`{ node: 'VStack', kind: 'stack' }`), in the spec's order. */
export function specConstructors(spec) {
  const out = [];
  for (const [kind, entry] of Object.entries(spec.nodes)) {
    if (typeof entry !== 'object' || entry === null) continue;
    for (const node of entry.constructors ?? []) out.push({ node, kind });
  }
  return out;
}

/** The views a Swift source declares at its top level, public: a struct, a function or a type alias an app's emitted Swift can name.
 * One file's `private struct Stack` is no node, nor a member nested in a type (the token enum `ToolbarSpacer` in
 * `Tokens.generated.swift`), nor a class or an enum (the standard library's window, `Viewport`): SwiftUI draws no class or enum. */
export function swiftDeclarations(text) {
  const declared =
    /^(?:@\w+[ \t]+)*public[ \t]+(?:struct|func|typealias)[ \t]+([A-Z][A-Za-z0-9]*)/gm;
  return new Set([...text.matchAll(declared)].map((m) => m[1]));
}

/** The public views a `.bloom` source declares (`public struct X: View`, generics and other conformances allowed). */
export function bloomViews(text) {
  const views = /^\s*public\s+struct\s+([A-Z][A-Za-z0-9]*)\s*(?:<[^>{]*>)?\s*:\s*[^{\n]*\bView\b/gm;
  return new Set([...text.matchAll(views)].map((m) => m[1]));
}

const SUFFIXES = ['web', 'android', 'ios', 'native', 'tv'];

/** Of `.bloom` files, the ones `platform` reads: its own alternative, then `.native` (not on the web), then the plain file. */
export function forPlatform(files, platform) {
  const rank = (file) => {
    const stem = file.replace(/\.bloom$/, '');
    const dot = stem.lastIndexOf('.');
    const suffix = dot > stem.lastIndexOf('/') ? stem.slice(dot + 1) : '';
    if (!SUFFIXES.includes(suffix)) return { key: stem, rank: 3 };
    const key = stem.slice(0, dot);
    if (suffix === platform) return { key, rank: 0 };
    if (suffix === 'native' && platform !== 'web') return { key, rank: 2 };
    return null;
  };
  const best = new Map();
  for (const file of files) {
    const r = rank(file);
    if (!r) continue;
    const was = best.get(r.key);
    if (!was || r.rank < was.rank) best.set(r.key, { rank: r.rank, file });
  }
  return [...best.values()].map((b) => b.file).sort();
}

/** What each platform draws, and where a `.bloom` view comes from. */
export function drawn() {
  const sets = {
    web: rustTable(
      read('compiler/crates/lang/src/emit/dom.rs'),
      'pub(crate) const NODES: &[&str] = &[',
    ),
    android: rustTable(read('compiler/crates/native/src/kotlin.rs'), '\nconst NODES: &[&str] = &['),
    ios: new Set(),
  };
  for (const file of walk('runtime/ios/Sources', '.swift')) {
    for (const name of swiftDeclarations(read(file))) sets.ios.add(name);
  }
  const problems = [];
  for (const entry of LOWERED) {
    let text = '';
    try {
      text = read(entry.file);
    } catch {
      // A missing file is a stale entry, reported below.
    }
    if (text.includes(entry.text)) sets[entry.platform].add(entry.node);
    else
      problems.push(
        `LOWERED: ${entry.file} no longer has \`${entry.text}\`, which drew \`${entry.node}\` on ${entry.platform}: remove the entry or point it at the code that does it now.`,
      );
  }
  // BloomUI's packages (`ui/Sources`, `ui/social/Sources`) and the standard library; never their tests or checks.
  const bloomFiles = [
    ...walk('ui', '.bloom').filter((file) => file.includes('/Sources/')),
    ...walk('stdlib', '.bloom'),
  ];
  const modules = new Map();
  for (const platform of PLATFORMS) {
    for (const file of forPlatform(bloomFiles, platform)) {
      for (const view of bloomViews(read(file))) {
        sets[platform].add(view);
        if (!modules.has(view)) modules.set(view, relative(root, join(root, file)));
      }
    }
  }
  return { sets, modules, problems };
}

/** Each constructor and the platforms that do not draw it. */
export function coverage(spec, sets) {
  return specConstructors(spec).map(({ node, kind }) => ({
    node,
    kind,
    missing: PLATFORMS.filter((p) => !sets[p].has(node)),
  }));
}

/** The allowlist's text: `$comment` first, then one entry per line, by node name. */
export function allowlistText(allowlist) {
  const { $comment, ...entries } = allowlist;
  const lines = [];
  if ($comment !== undefined)
    lines.push(`  "$comment": ${JSON.stringify($comment, null, 2).replace(/\n/g, '\n  ')}`);
  for (const name of Object.keys(entries).sort()) {
    const { missing, owner, ...rest } = entries[name];
    const fields = [`"missing": ${JSON.stringify(missing)}`, `"owner": ${JSON.stringify(owner)}`];
    for (const [key, value] of Object.entries(rest))
      fields.push(`${JSON.stringify(key)}: ${JSON.stringify(value)}`);
    lines.push(`  ${JSON.stringify(name)}: { ${fields.join(', ')} }`);
  }
  return `{\n${lines.join(',\n')}\n}\n`;
}

/** The allowlist held to the coverage: what is undrawn and not listed, and what is listed and stale. */
export function compare(rows, allowlist) {
  const problems = [];
  const byName = new Map(rows.map((r) => [r.node, r]));
  for (const row of rows) {
    if (row.missing.length === 0) continue;
    const entry = allowlist[row.node];
    const listed = new Set(entry?.missing ?? []);
    const unlisted = row.missing.filter((p) => !listed.has(p));
    if (unlisted.length > 0) {
      problems.push(
        `\`${row.node}\` (${row.kind}) is not drawn on ${unlisted.join(', ')}: port it (a BloomUI .bloom module draws it everywhere) or remove it from the spec. Only a node being ported now goes in scripts/node-coverage-allowlist.json, with its owner.`,
      );
    }
  }
  for (const [name, entry] of Object.entries(allowlist)) {
    if (name.startsWith('$')) continue;
    const row = byName.get(name);
    if (!row) {
      problems.push(`allowlist: \`${name}\` is no longer a node of the spec: remove its entry.`);
      continue;
    }
    if (typeof entry.owner !== 'string' || entry.owner.trim() === '') {
      problems.push(
        `allowlist: \`${name}\` names no owner: who is porting it now (an agent, a person, a pull request).`,
      );
    }
    if (row.missing.length === 0) {
      problems.push(`allowlist: \`${name}\` is drawn on every platform now: remove its entry.`);
      continue;
    }
    const drawnNow = (entry.missing ?? []).filter((p) => !row.missing.includes(p));
    if (drawnNow.length > 0) {
      problems.push(
        `allowlist: \`${name}\` is drawn on ${drawnNow.join(', ')} now: take ${drawnNow.length > 1 ? 'them' : 'it'} out of its entry.`,
      );
    }
  }
  return problems;
}

function main(args) {
  const spec = JSON.parse(read('compiler/spec/language.json'));
  const { sets, modules, problems: lowered } = drawn();
  const rows = coverage(spec, sets);
  if (args.includes('--json') || args.includes('--report')) {
    const undrawn = rows.filter((r) => r.missing.length > 0);
    if (args.includes('--json')) {
      console.log(JSON.stringify({ undrawn, bloomViews: Object.fromEntries(modules) }, null, 2));
    } else {
      for (const r of undrawn)
        console.log(`${r.node.padEnd(28)} ${r.kind.padEnd(28)} ${r.missing.join(' ')}`);
      console.log(`\n${undrawn.length} of ${rows.length} constructors lack a platform.`);
    }
    return 0;
  }
  const allowlistFile = read('scripts/node-coverage-allowlist.json');
  const allowlist = JSON.parse(allowlistFile);
  if (args.includes('--format')) {
    writeFileSync(join(root, 'scripts/node-coverage-allowlist.json'), allowlistText(allowlist));
    return 0;
  }
  const problems = [...lowered, ...compare(rows, allowlist)];
  if (allowlistFile !== allowlistText(allowlist))
    problems.push(
      'scripts/node-coverage-allowlist.json is not one entry per line in alphabetical order: run node scripts/check-node-coverage.mjs --format',
    );
  for (const p of problems) console.error(p);
  const listed = Object.keys(allowlist).filter((k) => !k.startsWith('$')).length;
  if (problems.length > 0) {
    console.error(`\nNode coverage: ${problems.length} problem(s).`);
    return 1;
  }
  console.log(
    `Node coverage: every node of the spec is drawn on every platform, but the ${listed} being ported (scripts/node-coverage-allowlist.json).`,
  );
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
