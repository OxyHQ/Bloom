/** @jest-environment node */
// The colour and paint engine is typed source (`src/paint-engine`), recovered from the React kit's bundle it was shipped as. This holds it to
// what that bundle answered across its themes, keeps React out of it, and keeps what a page loads first apart from what it loads by need.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import * as core from '../paint-engine';
import * as solve from '../paint-engine/solve';
import { paintCases } from './paint-cases';

const ENGINE = join(__dirname, '../paint-engine');
const golden = JSON.parse(readFileSync(join(__dirname, 'paint-engine.golden.json'), 'utf8'));

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : name.endsWith('.ts') ? [path] : [];
  });

/** The engine's modules a module reaches through its static imports (`import … from`, `export … from`, not a type's), itself included. */
function reached(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const [, spec] of text.matchAll(
      /^(?:import|export)\b(?!\s+type\b)[^'"]*?from\s+'(\.[^']+)'/gm,
    )) {
      const base = resolve(dirname(file), spec!);
      const target = [`${base}.ts`, join(base, 'index.ts')].find((f) => {
        try {
          return statSync(f).isFile();
        } catch {
          return false;
        }
      });
      if (target) visit(target);
    }
  };
  visit(entry);
  return new Set([...seen].map((f) => relative(ENGINE, f)));
}

it('answers what the bundle it was recovered from answered, for every preset in both schemes and for seeds over every variant and contrast', () => {
  // A difference here is a palette or a paint that changed: if it is meant, regenerate the digests (`paintCases`) with the change.
  expect(paintCases({ ...core, ...solve })).toEqual(golden);
});

it('imports no React and no React Native', () => {
  for (const file of sources(ENGINE)) {
    const code = readFileSync(file, 'utf8');
    expect({
      file: relative(ENGINE, file),
      react: /from '(react|react-native)(\/[^']*)?'|require\(/.test(code),
    }).toEqual({
      file: relative(ENGINE, file),
      react: false,
    });
  }
});

it('loads by need: the solving (the colour engine, the policy, the presets) and the presets’ catalog are not what a page loads first', () => {
  const first = reached(join(ENGINE, 'index.ts'));
  for (const solving of [
    'solve.ts',
    'theme/build-theme.ts',
    'theme/build-theme-from-seed.ts',
    'theme/color-policy.ts',
    'theme/color-presets.ts',
    'theme/color-engine/generate-role-colors.ts',
    'theme/color-preset-catalog.ts',
  ])
    expect({ solving, first: first.has(solving) }).toEqual({ solving, first: false });
  // The page's runtime asks for the solving only with a dynamic import (`theme.ts`).
  const theme = readFileSync(join(__dirname, '../theme.ts'), 'utf8');
  expect(theme).toContain("import('./paint-engine/solve')");
  expect(theme).not.toMatch(/^import[^;]*'\.\/paint-engine\/solve'/m);
  for (const file of readdirSync(join(__dirname, '..')).filter((f) => f.endsWith('.ts'))) {
    expect({
      file,
      catalog: readFileSync(join(__dirname, '..', file), 'utf8').includes('color-preset-catalog'),
    }).toEqual({
      file,
      catalog: false,
    });
  }
});

it('names each preset in the standard library and on iOS as its catalog does', () => {
  const { COLOR_PRESET_REGISTRY } =
    require('../paint-engine/theme/color-preset-catalog') as typeof import('../paint-engine/theme/color-preset-catalog');
  // What `colorPresetLabel` says without a table entry: the id's words, capitalised.
  const capitalised = (name: string) =>
    name
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  const expected = Object.fromEntries(
    COLOR_PRESET_REGISTRY.filter((p) => p.displayName !== capitalised(p.name)).map((p) => [
      p.name,
      p.displayName,
    ]),
  );
  const table = (file: string) => {
    const text = readFileSync(join(__dirname, '../../../..', file), 'utf8');
    const block = text.split('COLOR_PRESET_DISPLAY_NAMES')[1]!.split('= [')[1]!.split('\n]')[0]!;
    return Object.fromEntries(
      [...block.matchAll(/"([^"]+)": "([^"]+)"/g)].map((m) => [m[1], m[2]]),
    );
  };
  expect(table('stdlib/Bloom/ColorPresets.bloom')).toEqual(expected);
  expect(table('runtime/ios/Sources/BloomUI/ColorPresets.swift')).toEqual(expected);
});

it('is the preset registry iOS reads (Presets.generated.swift): each preset’s recipe and catalog entry, in order, and who may wear it', () => {
  const catalog =
    require('../paint-engine/theme/color-preset-catalog') as typeof import('../paint-engine/theme/color-preset-catalog');
  const presets =
    require('../paint-engine/theme/color-presets') as typeof import('../paint-engine/theme/color-presets');
  const swift = readFileSync(
    join(__dirname, '../../../ios/Sources/BloomTheme/Generated/Presets.generated.swift'),
    'utf8',
  );
  const field = (entry: string, name: string) => {
    const m = entry.match(new RegExp(`\\b${name}: (nil|"[^"]*"|\\.[\\w]+|true|false)`));
    const v = m?.[1];
    return v === undefined || v === 'nil'
      ? undefined
      : v.startsWith('"')
        ? JSON.parse(v)
        : v.startsWith('.')
          ? v.slice(1)
          : v === 'true';
  };
  const entries = swift.split('ColorPresetRecipe(\n').slice(1);
  const camel = (name: string) => name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  expect(
    entries.map((e) =>
      [
        'name',
        'displayName',
        'family',
        'description',
        'hex',
        'variant',
        'secondaryHex',
        'tertiaryHex',
        'pairing',
        'featured',
        'label',
        'gate',
      ].map((f) => field(e, f)),
    ),
  ).toEqual(
    catalog.COLOR_PRESET_REGISTRY.map((p) => [
      camel(p.name),
      p.displayName,
      p.family,
      p.description,
      p.hex,
      p.variant,
      p.secondaryHex,
      p.tertiaryHex,
      p.pairing,
      p.featured,
      p.label,
      p.gate,
    ]),
  );
  const list = (name: string) =>
    [
      ...(
        swift.match(new RegExp(`static let ${name}: \\[AppColorName\\] = \\[([^\\]]*)\\]`))?.[1] ??
        ''
      ).matchAll(/\.(\w+)/g),
    ].map((m) => m[1]);
  expect(list('freeColorNames')).toEqual(presets.FREE_COLOR_NAMES.map(camel));
  expect(list('handleColorNames')).toEqual(presets.HANDLE_COLOR_NAMES.map(camel));
  expect(list('premiumColorNames')).toEqual(presets.PREMIUM_COLOR_NAMES.map(camel));
  expect(list('colorPlaygroundNames')).toEqual(catalog.COLOR_PLAYGROUND_NAMES.map(camel));
});

describe('a palette solved where its colour is saved (`colorPalette`)', () => {
  const { colorPalette, recipeOfColor } = solve;
  const { paletteTheme, paletteVars, isColorPalette, PALETTE_ENGINE } =
    require('../paint-engine/palette') as typeof import('../paint-engine/palette');
  const MODES = ['light', 'dark'] as const;
  const vars = (record: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(record).filter(([k]) => k.startsWith('--') && !k.startsWith('--color-')),
    );

  it('is, byte for byte, the theme and the variables a view solves on the page, for every preset and seed', () => {
    for (const preset of solve.APP_COLOR_NAMES) {
      const palette = JSON.parse(JSON.stringify(colorPalette(preset)));
      expect(isColorPalette(palette)).toBe(true);
      for (const mode of MODES) {
        expect(JSON.stringify(paletteTheme(palette, mode))).toBe(
          JSON.stringify(solve.buildTheme(preset as never, mode, false, undefined)),
        );
        expect(JSON.stringify(paletteVars(palette, mode))).toBe(
          JSON.stringify(vars(solve.buildScopeVars(preset as never, mode, undefined))),
        );
      }
    }
    for (const seed of [
      '#1d9bf0',
      '#ef4444',
      '#10b981',
      '#808080',
      '#000000',
      '#ffffff',
      '#ffd400',
      '#7c3aed',
    ]) {
      const palette = JSON.parse(JSON.stringify(colorPalette(seed)));
      for (const mode of MODES) {
        expect(JSON.stringify(paletteTheme(palette, mode))).toBe(
          JSON.stringify(
            solve.buildThemeFromSeed(seed, mode, undefined, undefined, {
              secondarySeed: undefined,
              tertiarySeed: undefined,
            }),
          ),
        );
        expect(JSON.stringify(paletteVars(palette, mode))).toBe(
          JSON.stringify(
            vars(
              solve.buildSeedScopeVars({
                seed,
                variant: undefined,
                contrastLevel: undefined,
                secondarySeed: undefined,
                tertiarySeed: undefined,
                mode,
              }),
            ),
          ),
        );
      }
    }
  });

  it('stands for the recipe a profile draws its saved colour in', () => {
    expect(recipeOfColor('Blue')).toEqual({ preset: 'blue' });
    expect(recipeOfColor('amber')).toEqual({ preset: 'yellow' });
    expect(recipeOfColor('#F50')).toEqual({ seed: '#ff5500' });
    expect(recipeOfColor(' #1D9BF0 ')).toEqual({ seed: '#1d9bf0' });
    expect(recipeOfColor('chartreuse')).toBeUndefined();
    expect(colorPalette('#zzz')).toBeUndefined();
  });

  it('names the engine that solved it, and a change to what the engine answers names another', () => {
    // When this fails the engine answers differently (paint-engine.golden.json changed): bump PALETTE_ENGINE, so servers solve their saved
    // colours again and a page draws no palette of the old engine, and pin the new pair here.
    const digest = require('node:crypto')
      .createHash('sha256')
      .update(readFileSync(join(__dirname, 'paint-engine.golden.json'), 'utf8'))
      .digest('hex')
      .slice(0, 16);
    expect({ engine: PALETTE_ENGINE, golden: digest }).toEqual({
      engine: '3',
      golden: 'e3c53ff02bcaf94e',
    });
  });

  it('carries only what a page reads, a fraction of the themes and variables it draws', () => {
    for (const color of ['amethyst-current', 'blue', '#1d9bf0', '#7c3aed']) {
      const palette = colorPalette(color)!;
      const sent = JSON.stringify(palette).length;
      const drawn = JSON.stringify(
        MODES.map((mode) => [paletteTheme(palette, mode), paletteVars(palette, mode)]),
      ).length;
      expect(sent).toBeLessThan(2200);
      expect(sent / drawn).toBeLessThan(0.2);
    }
    // Another engine's, or a scheme that is not this engine's shape, is none.
    const palette = colorPalette('#1d9bf0')!;
    expect(isColorPalette({ ...palette, engine: '1' })).toBe(false);
    expect(isColorPalette({ ...palette, light: palette.light.slice(1) })).toBe(false);
  });
});
