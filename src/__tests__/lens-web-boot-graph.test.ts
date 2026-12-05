import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

/**
 * The lens (`src/lens`: the upstream menu component and the lens base) is Android's. Web reaches
 * it through nothing: `floating/lens/native-lens.ts` resolves it with `load-native-lens.native.ts`,
 * and the native surface paint and drawer reveal are `.native` files. A `require()` inside a
 * platform check still puts a module in a web bundle (Mention's web boot: +6.9 KB gz), so this
 * walks every web entry of the package through imports, `require()` and `import()` and fails if
 * one reaches the lens.
 */
const root = join(__dirname, '..', '..');
const src = join(root, 'src');
const lens = join(src, 'lens') + sep;

type Platform = 'web' | 'native';

function resolveImport(from: string, spec: string, platform: Platform): string | undefined {
  const base = resolve(dirname(from), spec);
  const forks = platform === 'web' ? ['.web.ts', '.web.tsx'] : ['.native.ts', '.native.tsx'];
  const candidates = [
    ...forks.map((ext) => base + ext),
    base + '.ts',
    base + '.tsx',
    ...forks.map((ext) => join(base, 'index' + ext)),
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidates.find(existsSync);
}

/** The relative modules a file loads: value imports and re-exports, `require()` and `import()`. */
function dependencies(file: string, source: string): string[] {
  const specs: string[] = [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
      if (ts.isStringLiteral(node.moduleSpecifier)) specs.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        specs.push(node.moduleSpecifier.text);
      }
    } else if (
      ts.isCallExpression(node) &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const callee = node.expression;
      if (
        callee.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(callee) && callee.text === 'require')
      ) {
        specs.push(node.arguments[0].text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return specs.filter((spec) => spec.startsWith('.'));
}

/** Every source file reachable from `entries`, each with the file that first reached it. */
function graph(
  entries: readonly string[],
  platform: Platform,
  overrides = new Map<string, string>(),
): Map<string, string | null> {
  const parent = new Map<string, string | null>(entries.map((entry) => [entry, null]));
  const pending = [...entries];
  while (pending.length) {
    const file = pending.shift()!;
    for (const spec of dependencies(file, overrides.get(file) ?? readFileSync(file, 'utf8'))) {
      const target = resolveImport(file, spec, platform);
      if (target && !parent.has(target)) {
        parent.set(target, file);
        pending.push(target);
      }
    }
  }
  return parent;
}

function chain(parent: Map<string, string | null>, file: string): string {
  const files: string[] = [];
  for (let at: string | null | undefined = file; at; at = parent.get(at)) {
    files.push(relative(src, at));
  }
  return files.join(' <- ');
}

type Condition = { import?: string | { default?: string }; default?: string } | string;

/** The source of an export's web build: its `browser` file, else its `import` one. */
function webEntry(target: Record<string, Condition>): string | undefined {
  const pick = (condition: Condition | undefined): string | undefined => {
    if (!condition) return undefined;
    if (typeof condition === 'string') return condition;
    if (typeof condition.import === 'string') return condition.import;
    return condition.import?.default ?? condition.default;
  };
  const built = pick(target.browser) ?? pick(target.import);
  const match = built?.match(/^\.\/lib\/module\/(.+)\.js$/);
  if (!match) return undefined;
  const base = join(src, match[1]!);
  return [base + '.ts', base + '.tsx'].find(existsSync);
}

const exportsMap = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).exports as Record<
  string,
  Record<string, Condition> | string
>;

/** Every web entry of the package but the lens's own subpath (an Android module by design). */
const WEB_ENTRIES = Object.entries(exportsMap)
  .filter(([subpath, target]) => subpath !== './lens' && typeof target === 'object')
  .map(([, target]) => webEntry(target as Record<string, Condition>))
  .filter((entry): entry is string => entry !== undefined);

const at = (path: string) => join(src, path);

describe('web never reaches the lens', () => {
  test('the package has web entries to walk', () => {
    expect(WEB_ENTRIES.length).toBeGreaterThan(100);
    expect(WEB_ENTRIES).toContain(at('index.web.ts'));
    expect(WEB_ENTRIES).toContain(at('button/index.web.ts'));
  });

  test('no web entry reaches src/lens', () => {
    const reached = graph(WEB_ENTRIES, 'web');
    // The modules #1684 put in a web boot, through Button, SurfacePaint and AppShell.
    expect(reached.has(at('floating/lens/native-lens.ts'))).toBe(true);
    expect(reached.has(at('surface/SurfacePaint.tsx'))).toBe(true);
    expect(reached.has(at('app-shell/AppShellEngine.tsx'))).toBe(true);
    const leaks = [...reached.keys()]
      .filter((file) => file.startsWith(lens))
      .map((file) => chain(reached, file));
    expect(leaks).toEqual([]);
  });

  test('native still links the lens, its surface paint and the drawer reveal', () => {
    const reached = graph(
      [
        at('floating/lens/native-lens.ts'),
        at('surface/SurfacePaint.tsx'),
        at('bottom-sheet/BottomSheet.tsx'),
        at('app-shell/AppShellEngine.tsx'),
      ],
      'native',
    );
    expect(reached.has(at('floating/lens/load-native-lens.native.ts'))).toBe(true);
    expect(reached.has(at('lens/index.ts'))).toBe(true);
    expect(reached.has(at('surface/native-lens-paint.native.tsx'))).toBe(true);
    expect(reached.has(at('app-shell/NativeRevealContent.native.tsx'))).toBe(true);
    expect(reached.has(at('bottom-sheet/native-glass-morph.native.tsx'))).toBe(true);
  });

  test('detects a lens reached from a web module, by require() or import', () => {
    const loader = at('floating/lens/load-native-lens.ts');
    const required = `const lens = () => require('../../lens');\n${readFileSync(loader, 'utf8')}`;
    expect(
      graph([at('button/index.web.ts')], 'web', new Map([[loader, required]])).has(
        at('lens/index.ts'),
      ),
    ).toBe(true);
    const paint = at('surface/native-lens-paint.tsx');
    const imported = `import { getLensExpo } from '../lens/expo';\n${readFileSync(paint, 'utf8')}`;
    expect(
      graph([at('surface/SurfacePaint.tsx')], 'web', new Map([[paint, imported]])).has(
        at('lens/expo.ts'),
      ),
    ).toBe(true);
  });
});
