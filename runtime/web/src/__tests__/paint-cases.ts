// What the colour and paint engine answers, across its themes: every preset in light and dark (its theme, its scope's variables, the paints a
// scope of it bakes: surfaces, dialogs, menus, text fields and every button style and tone), a preset with its accents pinned, and seeds over
// every variant and contrast. Each case is a digest of what it answers, so `paint-engine-golden.test.ts` can hold the engine to the answers of
// the bundle it was recovered from (paint-engine.golden.json), byte for byte.
import { createHash } from 'node:crypto';
import { domStyleParts, modeRules, scopedModes } from '../paint';
import { DOM_PAINT_SPEC } from '../structure.generated';

type Mode = 'light' | 'dark';
// biome-ignore lint/suspicious/noExplicitAny: the engine is the module under test, taken as it is (the recovered source, or the bundle).
type Engine = any;

const MODES: readonly Mode[] = ['light', 'dark'];
export const SEEDS = [
  '#1d9bf0',
  '#ef4444',
  '#10b981',
  '#808080',
  '#000000',
  '#ffffff',
  '#ffd400',
  '#7c3aed',
];
export const VARIANTS = ['vivid', 'vibrant', 'expressive', 'tonalSpot', 'neutral', 'monochrome'];
const CONTRASTS = [undefined, -1, 0.5, 1];

const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** The stylesheet a scope of this palette injects (`theme.ts`' `scopeOf`), as one string. */
function scopeCss(
  engine: Engine,
  theme: (mode: Mode) => unknown,
  vars: (mode: Mode) => Record<string, string>,
) {
  const root = '[data-bloom-scope="case"]';
  const parts = (button?: { style: string; tone: string }) =>
    domStyleParts(
      {
        spec: DOM_PAINT_SPEC as never,
        theme: theme as never,
        active: { mode: 'system', root, button, scope: true },
      },
      engine,
    );
  return [
    scopedModes(
      modeRules((r) => r, vars),
      root,
    ),
    ...parts(),
    ...DOM_PAINT_SPEC.buttonStyle.flatMap((style) =>
      DOM_PAINT_SPEC.tone.flatMap((tone) => parts({ style, tone })),
    ),
  ].join('\n');
}

export function paintCases(engine: Engine, seeds = SEEDS): Record<string, string> {
  const out: Record<string, string> = {};
  out.names = digest([
    engine.APP_COLOR_NAMES,
    engine.HANDLE_COLOR_NAMES,
    engine.PREMIUM_COLOR_NAMES,
    Object.fromEntries(
      Object.entries(engine.APP_COLOR_PRESETS as Record<string, Record<string, unknown>>).map(
        ([name, p]) => [
          name,
          [p.hex, p.variant, p.secondaryHex, p.tertiaryHex, p.gate, p.label, p.tokens],
        ],
      ),
    ),
  ]);
  out.fonts = digest(engine.fontFamilies);
  out.textField = digest(
    Object.fromEntries(Object.entries(engine.textField).filter(([, v]) => typeof v !== 'function')),
  );
  out.skin = digest(
    ['#000000', '#3b2219', '#8d5524', '#c68642', '#ffdbac', '#ffffff'].map((c) =>
      engine.normalizeAvatarSkinColor(c),
    ),
  );
  for (const preset of engine.APP_COLOR_NAMES as string[]) {
    const theme = (mode: Mode) => engine.buildTheme(preset, mode);
    const vars = (mode: Mode) => engine.buildScopeVars(preset, mode);
    out[`preset ${preset}`] = digest([
      MODES.map((m) => [theme(m), vars(m)]),
      MODES.map((m) => engine.textField.resolveTextFieldPalette(theme(m))),
      scopeCss(engine, theme, vars),
    ]);
  }
  const accents = { secondaryHex: '#ff7a00', tertiaryHex: '#0057ff' };
  out['preset blue with accents'] = digest(
    scopeCss(
      engine,
      (m) => engine.buildTheme('blue', m, false, accents),
      (m) => engine.buildScopeVars('blue', m, accents),
    ),
  );
  for (const seed of seeds) {
    const rows = [];
    for (const variant of VARIANTS)
      for (const contrast of CONTRASTS)
        for (const mode of MODES)
          rows.push([
            engine.buildThemeFromSeed(seed, mode, variant, contrast, {}),
            engine.buildSeedScopeVars({ seed, variant, contrastLevel: contrast, mode }),
          ]);
    const accentsOf = { secondarySeed: '#ff7a00', tertiarySeed: '#0057ff' };
    out[`seed ${seed}`] = digest([
      rows,
      scopeCss(
        engine,
        (m) => engine.buildThemeFromSeed(seed, m, 'vivid', undefined, accentsOf),
        (m) => engine.buildSeedScopeVars({ seed, variant: 'vivid', mode: m, ...accentsOf }),
      ),
    ]);
  }
  return out;
}
