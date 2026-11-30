#!/usr/bin/env node
/**
 * The language's entries, from the files that define them. The root
 * (`src/index.ts`) is the language: its views, modifiers, values and
 * renderer. Each family of nodes is an entry of its own,
 * `@oxy.so/bloom-language/<family>`, one file in `src/entries/` re-exporting
 * the family's module in `src/controls/`; `/router` is the router. A family's
 * module declares its renderers where it defines its nodes
 * (`defineControls`), so an app's bundle carries the families it imports and
 * no other. `/screen-host` (`src/screen-host.ts`) is a screen's chrome drawn
 * as a Bloom Screen without the router, for a navigator of its own (the Bloom
 * router); like `/router`, it holds no nodes, so the compiler reads no views
 * from it.
 *
 * `/dom` is the DOM renderer's runtime (ADR 0004, `src/dom/index.ts`): what
 * bloomc's `--renderer dom` output imports, the web without React. `/dom/glyphs`
 * is its table of Bloom's glyphs, one export each, apart so a page that imports
 * one carries only it where the bundler does not tree-shake (Metro), and
 * `/dom/react` is the TEMPORARY React interop host (`BloomDomHost`, the one file
 * that imports React, an optional peer). They are another renderer's names,
 * not the language's (`/dom`'s `Text` is a DOM node): only `exports` lists
 * them, never the names table, the compiler's modules or the suites' module.
 *
 * This script writes, from `src/index.ts`, `src/router/index.ts`,
 * `src/screen-host.ts`, `src/entries/*.ts` and the DOM runtime's three files:
 *
 * - `package.json#exports`: one subpath per entry;
 * - `spec/entries.generated.json`: each entry's value exports, the table the
 *   codemod writes imports from and the reference names a node's entry from;
 * - `../bloom-language-compiler/crates/compiler/src/entries.generated.rs`: the
 *   modules the compiler reads language views from (the root and each family),
 *   and the module each family's names come from (`module_of`, bloomc's imports);
 * - `src/__tests__/support/language.generated.ts`: the root and every family's
 *   entry as one module, for the suites that draw every family (`import * as L`);
 *   the router, which needs Expo Router, is imported where a suite takes it.
 *
 * An entry is a barrel: `export { … } from '…'` and `export type { … } from
 * '…'` statements only, so its names are read from its text, and bare
 * `import './…';` statements, which load a module for its side effect. A name exported
 * by two entries fails the script.
 *
 * The root is itself made of entries, its slices: `export * from
 * './entries/<slice>'` (`/core`, the language without its chrome, and each
 * chrome family, `/command`…), so the root names what it did and an app's
 * imports keep their module. A slice is a subpath and a module the compiler
 * imports its names from (`module_of`), so a compiled module carries only the
 * chrome it draws, on native too. `spec/entries.generated.json` keeps the
 * root's names under `entries` (the codemod and the reference import from the
 * root) and the slices' under `slices`.
 *
 * `--check` writes nothing and fails when a committed output differs.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const compilerSource = join(packageRoot, '../bloom-language-compiler/crates/compiler/src');
const check = process.argv.includes('--check');
const MODULE = '@oxy.so/bloom-language';
/**
 * Whether the compiler's table (`entries.generated.rs`) lists the slices, so bloomc imports
 * each name from its slice (`module_of`). The compiler turns it on with the emit that imports
 * from them (#1142); until then its table is the families' alone.
 */
const COMPILER_SLICES = true;
/** The slices the compiler's table lists. */
const compilerSlices = () => (COMPILER_SLICES ? slices : []);

/** The slices `src/index.ts` is made of (`export * from './entries/<slice>'`), in order. */
const slices = [];

/** The value names a barrel exports (its `export type` names are left out). */
function valueExports(file) {
  const text = readFileSync(join(packageRoot, 'src', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const names = [];
  let rest = text;
  // A bare import loads a module for its side effect (a feature family registering what it
  // draws, package.json's \`sideEffects\`), adding no names. A compiler never elides one.
  for (const match of text.matchAll(/import\s*'\.[^']+';/g)) rest = rest.replace(match[0], '');
  // Only the root takes a slice whole.
  for (const match of text.matchAll(/export\s+\*\s+from\s*'\.\/entries\/([\w-]+)';/g)) {
    if (file !== 'index.ts') continue;
    rest = rest.replace(match[0], '');
    slices.push(match[1]);
    names.push(...valueExports(`entries/${match[1]}.ts`));
  }
  for (const match of text.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*from\s*'[^']+';/g)) {
    rest = rest.replace(match[0], '');
    if (match[1]) continue;
    for (const specifier of match[2].split(',')) {
      const name = specifier.trim();
      if (!name || name.startsWith('type ')) continue;
      names.push(name.split(/\s+as\s+/).pop());
    }
  }
  if (rest.trim())
    throw new Error(`src/${file}: an entry holds only re-exports, found:\n${rest.trim()}`);
  return names.sort();
}

const rootNames = valueExports('index.ts');
const families = readdirSync(join(packageRoot, 'src/entries'))
  .filter((file) => file.endsWith('.ts'))
  .map((file) => file.slice(0, -'.ts'.length))
  .filter((entry) => !slices.includes(entry))
  .sort();
for (const own of ['router', 'screen-host', 'dom'])
  if (families.includes(own) || slices.includes(own))
    throw new Error(`src/entries/${own}.ts: \`/${own}\` is not a family`);

/** Subpath (`.` for the root) → its source file under `src/`. */
const entries = [
  ['.', 'index.ts'],
  ['router', 'router/index.ts'],
  ['screen-host', 'screen-host.ts'],
  ...families.map((family) => [family, `entries/${family}.ts`]),
];

/** The DOM renderer's entries (ADR 0004): subpath → its source file under `src/`. */
const domEntries = [
  ['dom', 'dom/index.ts'],
  ['dom/glyphs', 'dom/glyphs.generated.ts'],
  ['dom/react', 'dom/react.ts'],
];

const table = { '.': rootNames };
const owner = new Map();
for (const [entry, file] of [
  ...slices.map((slice) => [slice, `entries/${slice}.ts`]),
  ...entries.slice(1),
]) {
  table[entry] = valueExports(file);
  for (const name of table[entry]) {
    if (owner.has(name))
      throw new Error(`${name} is exported by both ${owner.get(name)} and ${entry}`);
    owner.set(name, entry);
  }
}
/** The root's own names: none, once it is made of slices; any it declares besides. */
const rootOwn = rootNames.filter((name) => !owner.has(name));
for (const name of rootOwn) owner.set(name, '.');

const pkgPath = join(packageRoot, 'package.json');
const pkgText = readFileSync(pkgPath, 'utf8');
const pkg = JSON.parse(pkgText);
const conditions = (source) => {
  const base = source.slice(0, -'.ts'.length);
  return {
    'react-native': { types: `./lib/typescript/module/${base}.d.ts`, default: `./src/${source}` },
    import: { types: `./lib/typescript/module/${base}.d.ts`, default: `./lib/module/${base}.js` },
    require: {
      types: `./lib/typescript/commonjs/${base}.d.ts`,
      default: `./lib/commonjs/${base}.js`,
    },
  };
};
pkg.exports = Object.fromEntries([
  ...[...entries, ...slices.map((slice) => [slice, `entries/${slice}.ts`])].map(([entry, file]) => [
    entry === '.' ? '.' : `./${entry}`,
    conditions(file),
  ]),
  ...domEntries.map(([entry, file]) => [`./${entry}`, conditions(file)]),
  ['./package.json', './package.json'],
]);

const outputs = [
  [pkgPath, `${JSON.stringify(pkg, null, 2)}\n`],
  [
    join(packageRoot, 'spec/entries.generated.json'),
    `${JSON.stringify(
      {
        comment: `GENERATED by scripts/generate-entries.mjs from src/index.ts, src/router/index.ts, src/screen-host.ts and src/entries/*.ts. Do not edit. Each entry's value exports: "." is ${MODULE}, any other key ${MODULE}/<key>.`,
        entries: Object.fromEntries(entries.map(([entry]) => [entry, table[entry]])),
        slices: Object.fromEntries(slices.map((slice) => [slice, table[slice]])),
      },
      null,
      2,
    )}\n`,
  ],
  [
    join(compilerSource, 'entries.generated.rs'),
    [
      '//! GENERATED by packages/bloom-language/scripts/generate-entries.mjs from packages/bloom-language/src/entries. Do not edit.',
      '',
      '/// The modules the compiler reads language views from: the root and each',
      '/// family entry (`@oxy.so/bloom-language/<family>`).',
      'pub const LANGUAGE_MODULES: &[&str] = &[',
      `    "${MODULE}",`,
      ...families.map((family) => `    "${MODULE}/${family}",`),
      ...compilerSlices().map((slice) => `    "${MODULE}/${slice}",`),
      '];',
      '',
      "/// Each value a family's entry, or the router, exports, by name (sorted), and its",
      "/// module: what code that writes imports (bloomc's emitter) imports a constructor",
      "/// from (a layout's `Stack()` and `TabView()` are the router's).",
      'pub const FAMILY_EXPORTS: &[(&str, &str)] = &[',
      ...[...families, ...compilerSlices(), 'router']
        .flatMap((family) => table[family].map((name) => [name, `${MODULE}/${family}`]))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([name, module]) => `    ("${name}", "${module}"),`),
      '];',
      '',
      "/// The module that exports `name`: its family's entry, else the root.",
      "pub fn module_of(name: &str) -> &'static str {",
      '    FAMILY_EXPORTS',
      '        .binary_search_by(|(export, _)| (*export).cmp(name))',
      '        .map_or(LANGUAGE_MODULES[0], |at| FAMILY_EXPORTS[at].1)',
      '}',
      '',
    ].join('\n'),
  ],
];

outputs.push([
  join(packageRoot, 'src/__tests__/support/language.generated.ts'),
  [
    '// GENERATED by scripts/generate-entries.mjs. Do not edit.',
    '// The root and every family of the language as one module, for the suites that draw every family.',
    "export * from '../../index';",
    ...families.map((family) => `export * from '../../entries/${family}';`),
    '',
  ].join('\n'),
]);

let stale = false;
for (const [path, text] of outputs) {
  let current = '';
  try {
    current = readFileSync(path, 'utf8');
  } catch {}
  if (current === text) continue;
  if (check) {
    console.error(`${path} is not current: run node scripts/generate-entries.mjs`);
    stale = true;
  } else writeFileSync(path, text);
}
if (stale) process.exit(1);
