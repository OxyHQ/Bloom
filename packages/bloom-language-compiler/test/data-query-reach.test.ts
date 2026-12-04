/**
 * @jest-environment node
 *
 * A screen that reads no query loads none of the query engine (`@oxy.so/bloom-data`'s query,
 * query-observer, query-hooks and realtime), even in an app whose other screens query:
 *
 * - the compiled `Data.bloom` imports from its extern module (stdlib/Bloom/models.ts) only the
 *   names it reads, and exports each binding, so an unread one goes with its imports;
 * - models.ts imports the engine from its own entry (`@oxy.so/bloom-data/query`), never the root,
 *   which every screen that reads records loads.
 *
 * The bundle is Expo's tree shaking (`EXPO_UNSTABLE_TREE_SHAKING`, Mention's web build), over the
 * whole app: an export no module reads is removed, then every import no remaining code reads. It
 * never removes a module's own function, nor rewrites an import from a root to the module the
 * root re-exports it from, so a root that re-exports the engine loads it wherever any screen reads
 * it. Both reached Mention's first screen: a namespace import (`import * as`, every export read)
 * of models.ts, and its import of the engine from the root.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { transformSync } from '@babel/core';
import traverse, { type NodePath } from '@babel/traverse';
import type * as t from '@babel/types';

const { compileBloomModule } = require('../js/compile') as {
  compileBloomModule(source: string, filename: string): { code: string };
};

// The standard library compiles where an app's build puts it (`.bloom/std/Bloom`).
const APP = mkdtempSync(path.join(tmpdir(), 'data-query-reach-'));
const STD = path.join(APP, '.bloom/std/Bloom');
cpSync(path.resolve(__dirname, '../stdlib/Bloom'), STD, { recursive: true });
afterAll(() => rmSync(APP, { recursive: true, force: true }));
const DATA_SRC = path.resolve(__dirname, '../../bloom-data/src');
const DATA_BLOOM = path.join(STD, 'Data.bloom');
const ENGINE = ['query.ts', 'query-observer.ts', 'query-hooks.ts', 'realtime.ts'].map((f) =>
  path.join(DATA_SRC, f),
);

/** What a module's top-level statement declares, exports, imports and reads. */
type Statement = {
  /** Names it exports from its own declaration or bindings (`export function a`, `export { a }`). */
  exports: string[];
  /** `export { a as b } from "s"`: b → [s, a]. */
  reexports: Map<string, [string, string]>;
  /** `export * from "s"`. */
  exportAll?: string;
  /** `import "s"`: read for its effect. */
  bare?: string;
  /** Its import bindings: local → [source, imported name or `*`]. */
  imports: Map<string, [string, string]>;
  /** Module-scope names it declares. */
  declares: string[];
  /** Module-scope names it reads. */
  reads: Set<string>;
  /** An import or export statement only: live only when something reads it. */
  passive: boolean;
};

function statementsOf(file: string, code: string): Statement[] {
  const result = transformSync(code, {
    filename: file.endsWith('.bloom') ? `${file}.ts` : file,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-typescript'), { onlyRemoveTypeImports: false }]],
    ast: true,
    code: false,
  });
  const out: Statement[] = [];
  const ast = result?.ast;
  if (!ast) throw new Error(`${file}: no AST`);
  traverse(ast, {
    Program(program) {
      for (const stmt of program.get('body')) {
        const s: Statement = {
          exports: [],
          reexports: new Map(),
          imports: new Map(),
          declares: Object.keys(stmt.getBindingIdentifiers()),
          reads: new Set(),
          passive: false,
        };
        const node = stmt.node;
        if (node.type === 'ImportDeclaration') {
          s.passive = true;
          if (node.specifiers.length === 0) s.bare = node.source.value;
          for (const spec of node.specifiers) {
            const imported =
              spec.type === 'ImportNamespaceSpecifier'
                ? '*'
                : spec.type === 'ImportDefaultSpecifier'
                  ? 'default'
                  : spec.imported.type === 'Identifier'
                    ? spec.imported.name
                    : spec.imported.value;
            s.imports.set(spec.local.name, [node.source.value, imported]);
          }
        } else if (node.type === 'ExportAllDeclaration') {
          s.passive = true;
          s.exportAll = node.source.value;
        } else if (node.type === 'ExportNamedDeclaration') {
          s.passive = true;
          if (node.declaration) s.exports.push(...Object.keys(stmt.getBindingIdentifiers()));
          for (const spec of node.specifiers) {
            if (spec.type !== 'ExportSpecifier') continue;
            const exported =
              spec.exported.type === 'Identifier' ? spec.exported.name : spec.exported.value;
            if (node.source) s.reexports.set(exported, [node.source.value, spec.local.name]);
            else {
              s.exports.push(exported);
              s.reads.add(spec.local.name);
            }
          }
        } else if (node.type === 'ExportDefaultDeclaration') {
          s.passive = true;
          s.exports.push('default');
        }
        // Any other statement stays: Expo's tree shaking removes exports and imports, never a
        // module's own declarations (its minifier drops an unread one, after the imports are
        // settled), so what such a statement reads stays imported.
        stmt.traverse({
          ReferencedIdentifier(ref: NodePath<t.Identifier | t.JSXIdentifier>) {
            const binding = ref.scope.getBinding(ref.node.name);
            if (binding && binding.scope === program.scope) s.reads.add(ref.node.name);
          },
        });
        out.push(s);
      }
      program.stop();
    },
  });
  return out;
}

/** A module's path for `source` imported from `from`, or `undefined` for one outside the check. */
function resolve(from: string, source: string): string | undefined {
  if (source === '@oxy.so/bloom-data') return path.join(DATA_SRC, 'index.ts');
  if (source === '@oxy.so/bloom-data/query') return path.join(DATA_SRC, 'query-engine.ts');
  if (!source.startsWith('.') || source.endsWith('.bloom')) return undefined;
  const base = path.resolve(path.dirname(from), source);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/** A module the app reads: its path, its code when not the file's, and the names it reads. */
type Entry = { file: string; code?: string; reads: string[] };

/**
 * An app's bundle as Expo's tree shaking leaves it, every module free of effects
 * (`sideEffects: false`, as Bloom Data and the language declare): the names each `entries` module
 * reads decide what every module keeps, the app's screens together. Returns the modules each
 * module loads as it loads (`import`s kept, followed), by path.
 */
function bundle(entries: Entry[], code: Map<string, string> = new Map()) {
  const parsed = new Map<string, Statement[]>();
  const statements = (file: string) => {
    let s = parsed.get(file);
    if (!s) {
      s = statementsOf(file, code.get(file) ?? readFileSync(file, 'utf8'));
      parsed.set(file, s);
    }
    return s;
  };
  for (const entry of entries) if (entry.code) code.set(entry.file, entry.code);
  const requested = new Map<string, Set<string>>();
  const edges = new Map<string, Set<string>>();
  const queue: [string, string | null][] = entries.flatMap((e) =>
    e.reads.map((n): [string, string] => [e.file, n]),
  );
  const request = (from: string, source: string, name: string | null) => {
    const file = resolve(from, source);
    if (!file) return;
    edges.set(from, (edges.get(from) ?? new Set()).add(file));
    queue.push([file, name]);
  };
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [file, name] = next;
    const seen = requested.get(file) ?? new Set<string>();
    const fresh = !requested.has(file);
    requested.set(file, seen);
    if (name === null ? !fresh : seen.has(name) || seen.has('*')) continue;
    if (name !== null) seen.add(name);
    const body = statements(file);
    const wanted = (n: string) => seen.has('*') || seen.has(n);
    // Live: every statement that runs as the module loads, and the exports read.
    const live = new Set(body.filter((s) => !s.passive || s.exports.some(wanted) || s.bare));
    for (let grew = true; grew; ) {
      grew = false;
      const reads = new Set([...live].flatMap((s) => [...s.reads]));
      for (const s of body) {
        if (!live.has(s) && s.declares.some((d) => reads.has(d))) {
          live.add(s);
          grew = true;
        }
      }
    }
    const reads = new Set([...live].flatMap((s) => [...s.reads]));
    for (const s of body) {
      if (s.bare && fresh) request(file, s.bare, null);
      for (const [local, [source, imported]] of s.imports) {
        if (reads.has(local)) request(file, source, imported);
      }
      for (const [exported, [source, imported]] of s.reexports) {
        if (wanted(exported)) request(file, source, imported);
      }
    }
    const local = new Set(body.flatMap((s) => [...s.exports, ...s.reexports.keys()]));
    for (const { exportAll } of body) {
      if (!exportAll) continue;
      for (const n of seen) if (n === '*' || !local.has(n)) request(file, exportAll, n);
    }
  }
  /** Bloom Data's modules `file` loads as it loads, by name. */
  return (file: string): string[] => {
    const loaded = new Set([file]);
    for (const at of loaded) for (const to of edges.get(at) ?? []) loaded.add(to);
    return [...loaded].filter((f) => f.startsWith(DATA_SRC)).map((f) => path.basename(f));
  };
}

const compiled = compileBloomModule(readFileSync(DATA_BLOOM, 'utf8'), DATA_BLOOM).code;
const MODELS = path.join(STD, 'models.ts');
const ENGINE_NAMES = ENGINE.map((f) => path.basename(f));

/** An app's first screen: it reads records from Bloom Data's root, as Oxy's services do. */
const BOOT: Entry = {
  file: path.join(APP, 'boot.ts'),
  code: "import { currentStore, entity, useEntity, withStore } from '@oxy.so/bloom-data';\nexport const boot = [currentStore, entity, useEntity, withStore];\n",
  reads: ['boot'],
};

/** A screen that reads `names` from Data.bloom (`code`, the compiled module by default). */
const screen = (reads: string[], code = compiled): Entry => ({ file: DATA_BLOOM, code, reads });

describe("Bloom Data's query engine is loaded only by what reads it", () => {
  it('Data.bloom imports from its extern module the names it reads, never the module whole', () => {
    expect(compiled).not.toMatch(/import \* as \w+ from "\.\/models"/);
    expect(compiled).toMatch(
      /import \{[^}]*\bmodelRegister as __extern0\$modelRegister\b[^}]*\} from "\.\/models"/,
    );
  });

  it('a screen of models only loads none of it', () => {
    const loads = bundle([screen(['modelStore', 'useRecordQuery'])]);
    expect(loads(DATA_BLOOM)).toContain('entity.ts');
    for (const engine of ENGINE_NAMES) expect(loads(DATA_BLOOM)).not.toContain(engine);
  });

  it('the first screen loads none of it while another screen queries', () => {
    const loads = bundle([BOOT, screen(['useKeyedQuery', 'usePagedQuery', 'Realtime$$listen'])]);
    expect(loads(DATA_BLOOM)).toEqual(expect.arrayContaining(ENGINE_NAMES));
    expect(loads(BOOT.file)).toContain('entity.ts');
    for (const engine of ENGINE_NAMES) expect(loads(BOOT.file)).not.toContain(engine);
  });

  // The checks see the two ways the engine reached Mention's first screen.
  it('sees an extern module imported whole', () => {
    const whole = compiled.replace(
      /import \{[^}]*\} from "\.\/models";/,
      'import * as __models from "./models"; void __models;',
    );
    expect(bundle([screen(['modelStore'], whole)])(DATA_BLOOM)).toEqual(
      expect.arrayContaining(ENGINE_NAMES),
    );
  });

  it("sees the engine imported from Bloom Data's root", () => {
    const fromRoot = readFileSync(MODELS, 'utf8').replace(
      "from '@oxy.so/bloom-data/query'",
      "from '@oxy.so/bloom-data'",
    );
    const loads = bundle([BOOT, screen(['useKeyedQuery'])], new Map([[MODELS, fromRoot]]));
    expect(loads(BOOT.file)).toEqual(expect.arrayContaining(['query.ts', 'query-hooks.ts']));
  });
});
