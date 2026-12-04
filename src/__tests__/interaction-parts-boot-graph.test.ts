import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

/**
 * Parts a screen shows only after an interaction (a toast on screen, an open date
 * picker) load with a dynamic `import()`, so a web bundler puts them in their own
 * chunk instead of an app's boot bundle (Mention's web boot: Bloom 24.5.0 was
 * +11.6 KB gz over its cap). This walks the STATIC import graph of the modules
 * that are on screen at boot and fails if one of those parts is reachable again.
 */
const src = join(__dirname, '..');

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

/** Every Bloom source file reachable from `entry` through static, value imports. */
function staticGraph(
  entry: string,
  platform: Platform,
  overrides = new Map<string, string>(),
): { reached: Set<string>; lazy: Set<string> } {
  const reached = new Set<string>();
  const lazy = new Set<string>();
  const pending = [entry];
  while (pending.length) {
    const file = pending.pop()!;
    if (reached.has(file)) continue;
    reached.add(file);
    const source = ts.createSourceFile(
      file,
      overrides.get(file) ?? readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        const target = resolveImport(file, node.arguments[0].text, platform);
        if (target) lazy.add(target);
      }
      ts.forEachChild(node, visit);
    };
    for (const statement of source.statements) {
      visit(statement);
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
      if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
      const spec = statement.moduleSpecifier;
      if (!spec || !ts.isStringLiteral(spec) || !spec.text.startsWith('.')) continue;
      const target = resolveImport(file, spec.text, platform);
      if (target) pending.push(target);
    }
  }
  return { reached, lazy };
}

const at = (path: string) => join(src, path);
const rel = (files: Iterable<string>) => [...files].map((file) => relative(src, file)).sort();

/** A boot entry, the parts it must load lazily, and the module that loads them. */
const CASES = [
  {
    entry: 'toast/index.ts',
    loader: 'toast/ToasterOverlay.tsx',
    parts: [
      'toast/ToasterOverlay.tsx',
      'toast/ToastRow.tsx',
      'toast/ToastContent.tsx',
      'toast/ToastSwipeHandler.tsx',
      'toast/Positioner.tsx',
    ],
  },
  {
    entry: 'date-picker/DatePicker.tsx',
    loader: 'date-picker/picker-parts.ts',
    parts: [
      'date-picker/picker-parts.ts',
      'date-picker/Calendar.tsx',
      'date-picker/CalendarMonth.tsx',
      'date-picker/DateChipInput.tsx',
      'date-picker/SummaryPresence.tsx',
    ],
  },
  {
    entry: 'settings-modal/SettingsFields.tsx',
    loader: 'date-picker/picker-parts.ts',
    parts: [
      'date-picker/picker-parts.ts',
      'date-picker/Calendar.tsx',
      'date-picker/CalendarMonth.tsx',
    ],
  },
] as const;

describe('interaction-only parts stay out of the web boot bundle', () => {
  test.each(CASES)(
    '$entry imports its interaction-only parts lazily',
    ({ entry, loader, parts }) => {
      const { reached, lazy } = staticGraph(at(entry), 'web');
      expect(rel(parts.map(at).filter((part) => reached.has(part)))).toEqual([]);
      // The parts still exist and are still loaded: by import(), from the entry's graph.
      expect(rel(lazy)).toContain(loader);
      for (const part of parts) expect(existsSync(at(part))).toBe(true);
    },
  );
});

// A native bundle is one file: a lazy part saves nothing there and would cost a
// frame, so the `.native.ts` loaders link the parts statically (`loadedPart`).
describe('native links the same parts statically', () => {
  test.each(CASES)('$entry links its parts on native', ({ entry, parts }) => {
    const { reached } = staticGraph(at(entry), 'native');
    expect(rel(parts.map(at).filter((part) => !reached.has(part)))).toEqual([]);
  });
});

test('detects a static import of an interaction-only part', () => {
  const toaster = at('toast/Toaster.tsx');
  const regressed = `import { ToastRow } from './ToastRow';\n${readFileSync(toaster, 'utf8')}`;
  const { reached } = staticGraph(at('toast/index.ts'), 'web', new Map([[toaster, regressed]]));
  expect(reached.has(at('toast/ToastRow.tsx'))).toBe(true);

  const fields = at('settings-modal/SettingsFields.tsx');
  const barrel = `import { Calendar } from '../date-picker';\n${readFileSync(fields, 'utf8')}`;
  const viaBarrel = staticGraph(fields, 'web', new Map([[fields, barrel]]));
  expect(viaBarrel.reached.has(at('date-picker/CalendarMonth.tsx'))).toBe(true);
});
