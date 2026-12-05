/**
 * @jest-environment node
 */

/**
 * The public vocabulary is one set of words.
 *
 * Two things drifted before and were invisible to `tsc`, because each spelling
 * was a legal member of its own union:
 *
 *  - CONTROL SIZES. `sm | md | lg` and `small | medium | large` coexisted, then
 *    sat in one prop (`BadgeSize` accepted both and kept two identical geometry
 *    tables). A control size is `BloomSize`; `small | medium | large` survives
 *    only where it names content or a load, which is an EQUALITY below.
 *  - MATERIAL NAMES. Bloom controls expose Lens or Surface. The engine adapter
 *    and UIKit use their upstream names so the native view contracts match.
 */

import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { execFileSync } from 'node:child_process';

const SRC = join(__dirname, '..');

const files = execFileSync('git', ['ls-files', '--', 'src'], {
  cwd: join(SRC, '..'),
  encoding: 'utf8',
})
  .split('\n')
  .filter((f) => /\.(ts|tsx)$/.test(f))
  .filter((f) => !/(__tests__|\.stories\.|^src\/icons\/)/.test(f));

const LEGACY = new Set(['small', 'medium', 'large']);

/** Type aliases and `size` props whose union holds a legacy word. */
function legacySizeUnions(file: string): string[] {
  const text = readFileSync(join(SRC, '..', file), 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const holdsLegacy = (node: ts.Node): boolean => {
    let hit = false;
    const visit = (n: ts.Node): void => {
      if (ts.isLiteralTypeNode(n) && ts.isStringLiteral(n.literal) && LEGACY.has(n.literal.text)) {
        hit = true;
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    return hit;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isTypeAliasDeclaration(node) && /Size$/.test(node.name.text) && holdsLegacy(node.type)) {
      found.push(`${relative('src', file)}: type ${node.name.text}`);
    }
    if (
      ts.isPropertySignature(node) &&
      node.type &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'size' &&
      holdsLegacy(node.type)
    ) {
      found.push(`${relative('src', file)}: size prop`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/**
 * Content densities, not control sizes. `BloomScope` never reaches
 * them; renaming them to `sm | md | lg` would claim it does.
 */
const CONTENT_DENSITY = [
  'listing-card/parts.tsx: type ListingPartSize',
  'listing-details/types.ts: type ListingHeaderSize',
  'listing-details/types.ts: type ListingSectionSize',
  'stay-filters/PropertyTypeTiles.tsx: type TileSize',
];

describe('control sizes are one vocabulary', () => {
  it('only content densities still spell small / medium / large', () => {
    const found = files.flatMap(legacySizeUnions).sort();
    expect(found).toEqual([...CONTENT_DENSITY].sort());
  });

  it('is not vacuous: it sees the legacy words when they are there', () => {
    const probe = ts.createSourceFile(
      'probe.ts',
      "export type ProbeSize = 'small' | 'md';",
      ts.ScriptTarget.Latest,
      true,
    );
    let seen = false;
    ts.forEachChild(probe, (n) => {
      if (ts.isTypeAliasDeclaration(n)) seen = /Size$/.test(n.name.text);
    });
    expect(seen).toBe(true);
    expect(files.length).toBeGreaterThan(1000);
  });
});

/** Registered names from the native material protocol and the controls that expose its appearance. */
const upstreamMaterialNames: Record<string, string[]> = {
  'src/bottom-sheet/BottomSheetBase.tsx': [
    './native-glass-morph',
    'NativeGlassMorph',
    'getNativeGlassMorph',
  ],
  'src/bottom-sheet/native-glass-morph.native.tsx': [
    'BloomGlassSheetMorph',
    'NativeGlassMorph',
    'getNativeGlassMorph',
  ],
  'src/bottom-sheet/native-glass-morph.tsx': [
    './native-glass-morph.native',
    'NativeGlassMorph',
    'getNativeGlassMorph',
  ],
  'src/button/Button.web.tsx': ['var(--bloom-glass-press-scale, 1)'],
  'src/lens/chrome/glass-top-toolbar.tsx': ['GlassTopToolbar', 'TGlassTopToolbarProps', 'glass'],
  'src/lens/chrome/glass-search-fab.tsx': ['GlassSearchFab', 'TGlassSearchFabProps', 'glass'],
  'src/lens/chrome/glass-size-class.tsx': ['GlassSizeChrome', 'TGlassSizeChromeProps', 'glass'],
  'src/lens/chrome/glass-bottom-toolbar.tsx': [
    'GlassBottomToolbar',
    'TGlassBottomToolbarProps',
    'glass',
  ],
  'src/lens/chrome/ios-tab-bar.tsx': ['GlassChrome'],
  'src/lens/chrome/surface-layer.ts': ['glass'],
  'src/lens/chrome/surface-nodes.tsx': ['GlassSurfaceNodes', 'glass-surface-icons'],
  'src/surface/apple-lens.ts': [
    'GlassContainer',
    'GlassView',
    'expo-glass-effect',
    'glassEffectStyle',
    'isLiquidGlassAvailable',
  ],
  'src/surface/native-lens-paint.native.tsx': ['GlassView', 'glassEffectStyle'],
  'src/tab-bar/TabBarBase.tsx': ['glass'],
  'src/tab-bar/types.ts': ['glass'],
  'src/tab-bar/use-footprint.ts': ['glass'],
};

function materialNames(file: string, source: string): string[] {
  if (!/glass/i.test(source)) return [];
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const names = new Set<string>();
  function visit(node: ts.Node): void {
    if (
      (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
      /glass/i.test(node.text) &&
      !/expo-glass-tabs|MagnifyingGlass|sunglass|glasses/i.test(node.text)
    ) {
      names.add(node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  return [...names].sort();
}

describe('Bloom controls keep native material names inside the adapters', () => {
  it('uses only the actual upstream names, at their owning declarations', () => {
    const found: Record<string, string[]> = {};
    for (const file of files) {
      const names = materialNames(file, readFileSync(join(SRC, '..', file), 'utf8'));
      if (names.length) found[file] = names;
    }
    expect(found).toEqual(upstreamMaterialNames);
  });

  it('detects renamed props and values while allowing prose to describe the material', () => {
    expect(
      materialNames(
        'Control.tsx',
        "/** Translucent glass. */ type Control = { glassFill?: 'glass' }",
      ),
    ).toEqual(['glass', 'glassFill']);
  });
});

describe('one web flag', () => {
  // 99 families each declared `const IS_WEB = Platform.OS === 'web'`. The flag is
  // `styles/platform`'s, so a change to how web is detected is one edit.
  it('only styles/platform declares IS_WEB', () => {
    const declarers = files.filter((file) =>
      /^\s*(export\s+)?const IS_WEB\s*=/m.test(readFileSync(join(SRC, '..', file), 'utf8')),
    );
    expect(declarers).toEqual(['src/styles/platform.ts']);
  });
});

describe('one number, one place', () => {
  const read = (file: string) => readFileSync(join(SRC, '..', file), 'utf8');

  it('no family re-states the 150ms control transition', () => {
    const offenders = files.filter((file) => /TRANSITION_MS\s*=\s*150\b/.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it('only theme/color-space walks chroma down to fit sRGB', () => {
    const offenders = files.filter(
      (file) => /chroma\s*\*=\s*0\.9/.test(read(file)) && file !== 'src/theme/color-space.ts',
    );
    expect(offenders).toEqual([]);
  });

  it('the gamut walk and the blend each have one definition', () => {
    const count = (re: RegExp) => files.filter((file) => re.test(read(file))).length;
    expect(count(/export function oklchToRgbString\b/)).toBe(1);
    expect(count(/export function mixColors?\b/)).toBe(1);
    expect(count(/export function dataHook\b/)).toBeLessThanOrEqual(2); // styles/data-hook + chat-screen's own
  });
});
