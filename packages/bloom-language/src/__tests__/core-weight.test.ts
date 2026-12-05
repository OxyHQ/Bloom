import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const SRC = join(__dirname, '..');

/** The renderer table a fresh module registry ends with, after loading `load`. */
function controlsAfter(load: () => void): (kind: string) => unknown {
  let controlOf: (kind: string) => unknown = () => undefined;
  jest.isolateModules(() => {
    load();
    controlOf = require('../controls/draw').controlOf;
  });
  return controlOf;
}

/** The chrome kinds each family's module registers (chrome/<family>.ts), by module. */
const CHROME = {
  command: ['command'],
  settings: ['settings'],
  sidebar: ['sidebar'],
  rail: ['rail'],
  'bottom-toolbar': ['bottomToolbar'],
  layout: ['toolbarView', 'autoHideBar', 'resizeHandle', 'stickySection'],
} as const;

/** The Bloom families only the chrome draws: the core renderer must reach none of them. */
const CHROME_FAMILIES = ['command', 'settings-modal', 'sidebar', 'rail', 'bottom-toolbar'];
/** The language's chrome hosts, loaded only by their family's module. */
const CHROME_HOSTS = [
  'chrome/command-host',
  'chrome/settings-host',
  'chrome/sidebar-host',
  'chrome/rail-host',
  'chrome/bottom-toolbar-host',
  'chrome/layout-hosts',
];

const PLATFORM_SUFFIXES = ['.web', '.native', '.ios', '.android', ''];

/** Every file a relative specifier can resolve to, on any platform (Metro picks one per platform). */
function filesOf(from: string, specifier: string): string[] {
  const base = join(dirname(from), specifier);
  const out: string[] = [];
  for (const stem of [base, join(base, 'index')])
    for (const platform of PLATFORM_SUFFIXES)
      for (const ext of ['.tsx', '.ts']) {
        const file = `${stem}${platform}${ext}`;
        if (existsSync(file)) out.push(file);
      }
  return out;
}

/** The value imports and re-exports of a module (a type-only one loads nothing at run time). */
function valueImports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const out: string[] = [];
  const statement =
    /(?:^|\n)\s*(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(statement)) {
    if (match[5] !== undefined) {
      out.push(match[5]);
      continue;
    }
    if (match[2] !== undefined) continue;
    const clause = match[3] ?? '';
    const named = /\{([^}]*)\}/.exec(clause);
    const hasDefault = /^\s*[\w$]+\s*(,|$)/.test(clause) || clause.includes('*');
    const specifiers = named
      ? (named[1] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (!hasDefault && specifiers.length > 0 && specifiers.every((s) => s.startsWith('type ')))
      continue;
    out.push(match[4] as string);
  }
  return out;
}

/** The modules the core renderer loads, on any platform, and the packages it imports. */
function reachedFrom(entry: string): { modules: Set<string>; packages: Set<string> } {
  const modules = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (modules.has(file)) continue;
    modules.add(file);
    for (const specifier of valueImports(file)) {
      if (specifier.startsWith('.')) queue.push(...filesOf(file, specifier));
      else packages.add(specifier);
    }
  }
  return { modules, packages };
}

describe('the core renderer', () => {
  it('draws no chrome until the chrome family’s module is loaded', () => {
    const core = controlsAfter(() => require('../render'));
    for (const kinds of Object.values(CHROME))
      for (const kind of kinds) expect(core(kind)).toBeUndefined();

    const command = controlsAfter(() => {
      require('../render');
      require('../chrome/command');
    });
    expect(command('command')).toBeDefined();
    expect(command('settings')).toBeUndefined();
  });

  it('draws every chrome family through the root, which re-exports their constructors', () => {
    const root = controlsAfter(() => require('../index'));
    for (const kinds of Object.values(CHROME))
      for (const kind of kinds) expect(root(kind)).toBeDefined();
  });

  it.each([
    ['the renderer', 'render.tsx'],
    ['the core entry (`/core`, what bloomc imports a view from)', 'entries/core.ts'],
  ])('%s loads no chrome host and no Bloom family only the chrome draws', (_, entry) => {
    const { modules, packages } = reachedFrom(join(SRC, entry));
    const loaded = [...modules].map((file) =>
      relative(SRC, file).replace(/\.(web|native|ios|android)?\.?tsx?$/, ''),
    );
    for (const host of CHROME_HOSTS) expect(loaded).not.toContain(host);
    // The strings and their graphemes table are `/text`'s, one per app (the standard library's).
    expect(loaded).not.toContain('text');
    expect(loaded).not.toContain('generated/graphemes.generated');
    // What plays and what a view presents are their families' (`/motion`, `/overlays`,
    // `/confirmation-dialog`), loaded by the modules that chain them.
    for (const feature of [
      'motion/motion-node',
      'motion/text-roll',
      'motion/feature',
      'controls/overlays',
      'controls/confirmation-dialog',
      'platform/confirmation-host',
      'platform/confirmation-feature',
    ])
      expect(loaded).not.toContain(feature);
    for (const family of CHROME_FAMILIES) expect(packages).not.toContain(`@oxy.so/bloom/${family}`);
    // The walk reads real modules: the scrolls the core draws are in it.
    expect(loaded).toContain('chrome/scroll-area-hosts');
    expect(packages).toContain('@oxy.so/bloom/layout');
  });
});
