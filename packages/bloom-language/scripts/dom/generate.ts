// Generates the DOM runtime's files from the sources every backend reads (ADR 0004):
//
// - `tokens.generated.ts`: the scales of `spec/language.json` the modifiers apply (space,
//   corner, type, weight, widths, lengths, opacity), each colour role's CSS variable, and which of
//   the DOM's node kinds take each built-in environment value (`ENVIRONMENT_TAKERS`).
// - `styles.generated.ts`: the stylesheet (`STYLESHEET`, its CSS as a raw template literal, which
//   the React host injects and the compiler reads for `bloom build`'s `bloom.css`). The theme's
//   variables, light and dark, from Bloom's
//   theme engine (`buildScopeVars`, the canonical variables the React path's `BloomProvider`
//   sets); Bloom's one web material (`surfaceMaterialCss`, the Surface's own rules); and the
//   paints Bloom's components compute, baked per surface depth (the page, a card on it, a card
//   on that…) from Bloom's own functions: the surface ladder (`resolveSurfaceLayer`,
//   `resolveSurfaceMaterial`), the button palettes (`resolveButtonPalette`), the switch's
//   (`resolveBloomColors`, `resolveSwitchOffPaint`); then the nodes' rules (`nodes.css`).
//   A part only some pages need is wrapped in `/*needs:a,b*/ … /*end*/`: the DOM build keeps
//   it when every name it needs is a string the page's bundle holds (a button style, a tone).
//
// Bloom's modules import `react-native`; it is react-native-web here (`--preload`), as on the web.
//
//   bun run generate:dom [--check]   (in packages/bloom-language)
//
// An app's own colour preset (`Package.bloom`'s `App(theme:)`): `bloom build web --renderer dom`
// runs this script, embedded in the compiler, against the page's installed Bloom, for the
// stylesheet alone, baked from that preset (bloomc's `dom.rs`):
//
//   bun --preload ./react-native-web.ts generate.ts --preset blue --bloom <Bloom's root> --css <file>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const option = (name: string) => {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? undefined : argv[at + 1];
};
const here = import.meta.dir;
// Bloom's sources: this checkout's, or the installed package's an app build names.
const bloom = option('bloom') ?? join(here, '../../../..');
// The language package: its spec, and the runtime's own files (`src/dom`), published at
// `@oxy.so/bloom-language/dom`.
const language = join(here, '../..');
const out = join(language, 'src/dom');
// The colour preset the theme's paints are baked from: Bloom's default, or an app's own.
const PRESET = option('preset') ?? 'oxy';
// `--css <file>`: the stylesheet alone, written there; the runtime's files are left as they are.
const cssOut = option('css');
const spec = JSON.parse(readFileSync(join(language, 'spec/language.json'), 'utf8'));
const src = (path: string) => import(join(bloom, 'src', path));
const { buildScopeVars } = await src('theme/color-scope/style-builder.ts');
const { buildTheme } = await src('theme/build-theme.ts');
const { resolveSurfaceLayer } = await src('surface/use-surface-layer.ts');
const { resolveSurfaceMaterial } = await src('surface/resolve-surface-material.ts');
const { compositeOnto, resolveSurfaceOptics, surfaceOpticsVars, translucentTint } =
  await src('surface/shared.ts');
const { surfaceMaterialCss } = await src('surface/web-material.ts');
const { resolveButtonPalette, resolveButtonGeometry, resolveButtonRamps, BUTTON_SHADOW } =
  await src('button/shared.ts');
const { resolveBloomColors } = await src('appearance/colors.ts');
const { resolveSwitchOffPaint } = await src('switch/paint.ts');
const { filterColor, parseLook } = await src('surface/filter-color.ts');
const { resolveAccentColors } = await src('theme/accent-colors.ts');
const { resolveMenuPalette } = await src('floating/menu-palette.ts');
const { fontFamilies } = await src('fonts/tokens.ts');
const { TYPE_SCALE } = await src('typography/scale.ts');
const { parseRgba } = await src('theme/color-utils.ts');
const { surfaceTextOn } = await src('styles/surface-levels.ts');
const { mixColors } = await src('styles/color-contrast.ts');
const { resolveAvatarTint, avatarInitialsType, AVATAR_SIZES } = await src('avatar/initials.ts');
const { PATHS, PATH_VIEW_BOX } = await src('shapes/paths.ts');
const { SQUIRCLE_PATH } = await src('shapes/squircle-path.ts');
const { default: DEFAULT_AVATAR_IMAGE } = await src('avatar/default-avatar.ts');
const { chartHueTone, resolveChartCardPalette } = await src('chart-cards/palette.ts');
const textField = await src('text-field/shared.ts');
const { TEXT_FIELD_MESSAGES } = await src('text-field/messages.ts');
const { SEARCH_MESSAGES } = await src('search/messages.ts');
const { COMMON_MESSAGES } = await src('locale/common-messages.ts');

const scale = (name: string) =>
  // A rung named by its own value (`"6": 6`) is the number the modifier reads anyway: left out.
  Object.fromEntries(
    Object.entries(spec.scales[name] as Record<string, unknown>).filter(
      ([k, v]) => k !== '$comment' && String(v) !== k,
    ),
  );
const colors = Object.fromEntries(
  Object.entries(spec.colors as Record<string, unknown>)
    .filter(([k, v]) => k !== '$comment' && Array.isArray(v))
    .map(([k, v]) => {
      const web = (v as [string, string | null])[1];
      const css =
        web == null
          ? 'currentColor'
          : web.startsWith('#') || web === 'transparent'
            ? web
            : `var(--${web})`;
      return [k, css];
    }),
);
const tokens = {
  space: scale('space'),
  corner: scale('corner'),
  fontSize: scale('fontSize'),
  leading: scale('leading'),
  weight: scale('weight'),
  borderWidth: scale('borderWidth'),
  length: scale('length'),
  opacity: scale('opacity'),
  shrink: scale('shrink'),
  alignment: scale('alignment'),
  flex: scale('flex'),
  iconSize: scale('iconSize'),
  colors,
};
// The node kinds the DOM draws (`src/dom/nodes.ts`), by their constructors in the spec.
const DOM_CONSTRUCTORS = [
  'VStack',
  'HStack',
  'ZStack',
  'Spacer',
  'Divider',
  'Group',
  'Text',
  'RawText',
  'Button',
  'Toggle',
  'ScrollView',
  'Loading',
  'GroupedSection',
  'GroupedSectionItem',
  'SettingsSection',
  'SettingsSelect',
  'Admonition',
  'Checkbox',
  'Icon',
  'Avatar',
  'AvatarGroup',
  'Sparkline',
  'TextField',
  'SecureField',
  'Search',
  'ListItem',
];
const domKinds = new Set(
  Object.entries(spec.nodes as Record<string, { constructors?: string[] }>)
    .filter(([, node]) => node.constructors?.some((c) => DOM_CONSTRUCTORS.includes(c)))
    .map(([kind]) => kind),
);
// The runtime's tables only: a stylesheet alone (`--css`) needs none.
const { ENVIRONMENT_TAKERS } =
  cssOut === undefined
    ? await import(join(language, 'src/generated/spec.generated.ts'))
    : { ENVIRONMENT_TAKERS: {} };
// Each built-in value: the modifier a node inside takes it as, and the DOM's kinds that take it.
const takers = Object.fromEntries(
  Object.entries(ENVIRONMENT_TAKERS as Record<string, { own: string; kinds: string[] }>).map(
    ([name, { own, kinds }]) => [name, { own, kinds: kinds.filter((k) => domKinds.has(k)) }],
  ),
);
// Bloom's type ramp (`typography/scale.ts`), by family and weight: what `.font(.headline)` sets,
// as Bloom's `Text` sets its `variant` (the family's step at the text's weight); the big titles in
// the display face (`Typography.tsx`'s `isDisplayVariant`). The faces a `.font(.mono)` names.
const typeRamp: Record<string, Record<string, readonly [number, number, number]>> = {};
for (const [step, style] of Object.entries(
  TYPE_SCALE as Record<string, { fontSize: number; lineHeight: number; letterSpacing: number }>,
)) {
  const at = step.lastIndexOf('-');
  const family = step.slice(0, at);
  typeRamp[family] ??= {};
  typeRamp[family][step.slice(at + 1)] = [style.fontSize, style.lineHeight, style.letterSpacing];
}
const displayRamp = Object.keys(typeRamp).filter(
  (family) =>
    family === 'large-title' || family.startsWith('display-') || /^title-[123]$/.test(family),
);
const fontFace = {
  display: fontFamilies.display,
  mono: fontFamilies.mono,
  // The platform's own monospaced face (`style.ts`'s `FAMILY`).
  'system-mono': 'monospace',
};
const rampTs = `/** Bloom's type ramp: each family's [size, line height, tracking] by weight. */\nexport const typeRamp: Readonly<Record<string, Readonly<Record<string, readonly [number, number, number]>>>> = ${JSON.stringify(typeRamp)};\n/** The ramp's families set in the display face. */\nexport const displayRamp: readonly string[] = ${JSON.stringify(displayRamp)};\n/** The faces a font names (\`.font(.mono)\`). */\nexport const fontFace: Readonly<Record<string, string>> = ${JSON.stringify(fontFace)};\n`;

const ts = `// Generated by scripts/dom/generate.ts from spec/language.json. Do not edit.\n${Object.entries(
  tokens,
)
  .map(
    ([k, v]) =>
      `export const ${k}: Readonly<Record<string, ${k === 'colors' ? 'string' : k === 'flex' ? 'readonly [number, number | null, string | null]' : 'string | number'}>> = ${JSON.stringify(v)};\n`,
  )
  .join(
    '',
  )}${rampTs}/** Each built-in environment value: the modifier a node inside takes it as, and the kinds that take it. */\nexport const takers: Readonly<Record<string, { readonly own: string; readonly kinds: readonly string[] }>> = ${JSON.stringify(takers)};\n`;

const vars = (mode: 'light' | 'dark') =>
  Object.fromEntries(
    Object.entries(buildScopeVars(PRESET, mode) as Record<string, string>).filter(
      ([k]) => k.startsWith('--') && !k.includes('chart'),
    ),
  ) as Record<string, string>;

/** A declaration list from a record. */
const MODES = ['light', 'dark'] as const;
/**
 * The page's own choice of scheme, over the system's: `data-theme`, or what Bloom's theme
 * bootstrap sets from the reader's saved mode (`getThemeBootstrap`: `data-bloom-theme-mode`).
 */
const LIGHT = '[data-theme=light],[data-bloom-theme-mode=light]';
const DARK = '[data-theme=dark],[data-bloom-theme-mode=dark]';
const COLOR = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}\b|var\(--[\w-]+\)|\btransparent\b/g;

/**
 * One value for both modes: the same text, or the light and the dark colour in `light-dark()`
 * (a shadow's colours each in their own). `undefined` when they differ in more than colours.
 */
function bothModes(light: string, dark: string): string | undefined {
  if (light === dark) return light;
  if (light.replace(COLOR, '#') !== dark.replace(COLOR, '#')) return undefined;
  const darks = dark.match(COLOR) ?? [];
  let i = 0;
  return light.replace(COLOR, (c) => {
    const d = darks[i++];
    return c === d ? c : `light-dark(${c},${d})`;
  });
}

/** Declarations from a record. */
const declare = (record: Record<string, string>) =>
  Object.entries(record)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

/**
 * A rule in both modes: each value in `light-dark()` where only colours differ (the page's
 * `color-scheme` picks), and the rest in a dark rule under the system's or the page's choice.
 */
function moded(
  selector: (root: string) => string,
  body: (mode: 'light' | 'dark') => Record<string, string>,
): string {
  const light = body('light');
  const dark = body('dark');
  const shared: Record<string, string> = {};
  const darkOnly: Record<string, string> = {};
  for (const key of Object.keys(light)) {
    const merged = bothModes(light[key]!, dark[key] ?? light[key]!);
    if (merged === undefined) {
      shared[key] = light[key]!;
      darkOnly[key] = dark[key]!;
    } else {
      shared[key] = merged;
    }
  }
  const rules = Object.keys(shared).length ? [`${selector(':root')}{${declare(shared)}}`] : [];
  if (Object.keys(darkOnly).length) {
    rules.push(
      `@media (prefers-color-scheme:dark){${selector(`:root:not(${LIGHT})`)}{${declare(darkOnly)}}}`,
    );
    rules.push(`${selector(`:root:is(${DARK})`)}{${declare(darkOnly)}}`);
  }
  return rules.join('\n');
}
/**
 * `selector` at surface depth `depth`: the page, then each `.bl-surface` inside another. No
 * specificity (`:where`), so a node's own rule wins over its depth's, and the deeper depth,
 * written later, over the shallower.
 */
const atDepth = (depth: number) => (root: string) =>
  depth === 0 ? root : `:where(${root} ${Array(depth).fill('.bl-surface').join(' ')})`;
/**
 * `selector` at depth `depth` inside a dialog: the panel itself, then each `.bl-surface` inside it.
 * Written after the page's depths, so inside a dialog its own win.
 */
const inDialog = (depth: number) => (root: string) =>
  `:where(${root} ${['.bl-dialog', ...Array(depth).fill('.bl-surface')].join(' ')})`;
/** `selector` at depth `depth` inside a shell's solid panel: the panel, then its surfaces. */
const inPanel = (depth: number) => (root: string) =>
  `:where(${root} ${['.bl-panel-solid', ...Array(depth).fill('.bl-surface')].join(' ')})`;

const BUTTON_STYLES = spec.enums.buttonStyle as string[];
const TONES = spec.enums.tone as string[];
const DEPTHS = [0, 1, 2, 3];

type RGB = readonly [number, number, number];
const rgba = (color: string) => {
  const c = parseRgba(color);
  return { rgb: [c.r / 255, c.g / 255, c.b / 255] as RGB, a: c.a as number };
};
const rgb = (color: string): RGB => rgba(color).rgb;
const over = (front: { rgb: RGB; a: number }, back: RGB): RGB =>
  [0, 1, 2].map((i) => front.rgb[i]! * front.a + back[i]! * (1 - front.a)) as unknown as RGB;
const cssRgb = ([r, g, b]: RGB) =>
  `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
const looks = {
  light: parseLook(resolveSurfaceOptics(false).filter),
  dark: parseLook(resolveSurfaceOptics(true).filter),
};

/** A rung of a surface ladder: what a surface there paints, publishes and sits on. */
interface Step {
  theme: { colors: Record<string, string>; isDark: boolean };
  surface: string;
  level: number;
  fill: string;
  paint: string;
  solid: string;
  body: RGB;
}

/**
 * Bloom's ladder, as its components walk it, from `first`: each `.bl-surface` inside the one
 * before is a layer over what it publishes (`resolveSurfaceLayer`, `resolveSurfaceMaterial`).
 */
function climb(mode: 'light' | 'dark', first: Step, depths: readonly number[]): Step[] {
  const look = parseLook(resolveSurfaceOptics(mode === 'dark').filter);
  const steps: Step[] = [first];
  let { surface, level } = first;
  for (const depth of depths.slice(1)) {
    const layer = resolveSurfaceLayer(first.theme, surface, level);
    const material = resolveSurfaceMaterial({
      fill: layer.fill,
      parentFill: surface,
      parentLevel: level,
    });
    surface = material.publishedFill;
    level = layer.level;
    // Its body as Bloom bakes it in the flow (`baked-material.ts`): the tint over the backdrop
    // filtered, the backdrop being the body of what it sits on.
    const body = over(rgba(material.paintFill), filterColor(steps[depth - 1]!.body, look));
    steps.push({
      theme: first.theme,
      surface,
      level,
      fill: layer.fill,
      paint: material.paintFill,
      solid: material.solidFill,
      body,
    });
  }
  return steps;
}

/** What each depth of the page paints and sits on, per mode. */
const ladder = Object.fromEntries(
  MODES.map((mode) => {
    const theme = buildTheme(PRESET, mode);
    const surface = theme.colors.background as string;
    const page: Step = {
      theme,
      surface,
      level: 0,
      fill: surface,
      paint: surface,
      solid: surface,
      body: rgb(surface),
    };
    return [mode, climb(mode, page, DEPTHS)];
  }),
) as Record<'light' | 'dark', Step[]>;

/** A dialog's depths: the panel, then the surfaces inside it. */
const DIALOG_DEPTHS = [0, 1];

/**
 * What a dialog's panel publishes to what it holds (`CenteredCard`, `Dialog.web.tsx`): the page's
 * fill as a material over the page, so its controls read the page's fill at level 1, not the
 * page's own level 0 nor a raised surface's. The panel is a live material, and so is what is on it.
 */
const dialogLadder = Object.fromEntries(
  MODES.map((mode) => {
    const theme = buildTheme(PRESET, mode);
    const background = theme.colors.background as string;
    const material = resolveSurfaceMaterial({ fill: background, parentFill: background, level: 0 });
    const look = parseLook(resolveSurfaceOptics(mode === 'dark').filter);
    const panel: Step = {
      theme,
      surface: material.publishedFill,
      level: material.level,
      fill: background,
      paint: material.paintFill,
      solid: material.solidFill,
      body: over(rgba(material.paintFill), filterColor(rgb(background), look)),
    };
    return [mode, climb(mode, panel, DIALOG_DEPTHS)];
  }),
) as Record<'light' | 'dark', Step[]>;

/** A shell panel's depths: the panel, then the surfaces inside it. */
const PANEL_DEPTHS = [0, 1];

/**
 * What a shell's panel publishes to what it holds (`ContentPanel`, framed, `ContentPanel.web.tsx`):
 * the theme's card as a material over the page, baked in the flow (`useBakedMaterial`), so the
 * page in it, its header's controls and its surfaces read the panel's fill, not the page's.
 */
const panelLadder = Object.fromEntries(
  MODES.map((mode) => {
    const theme = buildTheme(PRESET, mode);
    const background = theme.colors.background as string;
    const card = theme.colors.card as string;
    const material = resolveSurfaceMaterial({ fill: card, parentFill: background, parentLevel: 0 });
    const look = parseLook(resolveSurfaceOptics(mode === 'dark').filter);
    const panel: Step = {
      theme,
      surface: material.publishedFill,
      level: material.level,
      fill: card,
      paint: material.paintFill,
      solid: material.solidFill,
      body: over(rgba(material.paintFill), filterColor(rgb(background), look)),
    };
    return [mode, climb(mode, panel, PANEL_DEPTHS)];
  }),
) as Record<'light' | 'dark', Step[]>;

/**
 * Every rung a control can sit on: the page's depths, then a dialog's, then a shell panel's. `needs` is what a page must
 * draw for the rung's rules to be in its stylesheet.
 */
const RUNGS = [
  ...DEPTHS.map((depth) => ({ at: atDepth(depth), steps: ladder, depth, needs: [] as string[] })),
  ...DIALOG_DEPTHS.map((depth) => ({
    at: inDialog(depth),
    steps: dialogLadder,
    depth,
    needs: ['bl-dialog'],
  })),
  ...PANEL_DEPTHS.map((depth) => ({
    at: inPanel(depth),
    steps: panelLadder,
    depth,
    needs: ['bl-shell'],
  })),
];

const parts: string[] = [];
const needs = (names: string[], css: string) =>
  parts.push(`/*needs:${names.join(',')}*/${css}/*end*/`);

// The page and each surface depth: what a surface there paints (`--bl-fill`, its material's
// tint; `--bloom-surface-solid`, its opaque body) and what its children sit on (`--bl-surface`).
for (const rung of RUNGS) {
  const { depth } = rung;
  const rules = moded(rung.at, (mode) => {
    const step = rung.steps[mode][depth]!;
    const optics = resolveSurfaceOptics(mode === 'dark');
    const off = resolveSwitchOffPaint({
      surface: step.surface,
      text: step.theme.colors.text,
      isDark: step.theme.isDark,
    });
    return {
      ...(depth === 0 && rung.steps === ladder ? surfaceOpticsVars(optics) : {}),
      '--bl-fill': step.paint,
      '--bloom-surface-solid': step.solid,
      '--bl-surface': step.surface,
      // The material in the flow is baked (`baked-material.ts`): what is behind it is flat, so
      // its backdrop filtered is a colour. A surface's own (its parent's body) and its
      // children's (its own body), each through the material's filter.
      '--bl-backdrop': cssRgb(filterColor(step.body, looks[mode])),
      '--bl-own-backdrop': cssRgb(
        filterColor(rung.steps[mode][Math.max(depth - 1, 0)]!.body, looks[mode]),
      ),
      // What the surface sits on: the gap between a grouped section's rows shows it.
      '--bl-under': depth === 0 ? step.surface : rung.steps[mode][depth - 1]!.surface,
      // The track is the material (`SurfacePaint`): its fill at the material's tint.
      '--bl-switch-off': translucentTint(off.track),
      '--bl-switch-off-thumb': off.thumb,
    };
  });
  if (rung.needs.length === 0) parts.push(rules);
  else needs(rung.needs, rules);
}
// An empty state's title is in Bloom's display face too (a dialog's part declares it as well).
needs(['bl-empty'], `:root{--bl-font-display:${fontFamilies.display}}`);
// An empty state's text, read relative to the surface it is on (`resolveEmptyStatePaint`,
// `surfaceTextOn`): its title's and its description's ink at each rung.
for (const rung of RUNGS) {
  const { depth } = rung;
  needs(
    ['bl-empty', ...rung.needs],
    moded(rung.at, (mode) => {
      const step = rung.steps[mode][depth]!;
      const paint = surfaceTextOn(step.theme, step.surface);
      return { '--bl-es-text': paint.text, '--bl-es-text2': paint.textSecondary };
    }),
  );
}
// The switch's ON paint, per tone (it does not depend on the surface).
for (const tone of TONES) {
  needs(
    ['bl-switch', tone],
    moded(atDepth(0), (mode) => {
      const paint = resolveBloomColors(buildTheme(PRESET, mode).colors, tone, 'solid');
      return {
        [`--bl-switch-${tone}`]: translucentTint(paint.background),
        [`--bl-switch-${tone}-thumb`]: paint.foreground,
      };
    }) +
      `.bl-switch.bl-tone-${tone}{--bl-switch-on:var(--bl-switch-${tone});--bl-switch-on-thumb:var(--bl-switch-${tone}-thumb)}`,
  );
}
// A list row's selected fill (`ListItemBase.tsx`): the surface it sits on mixed with the text colour,
// 6% (9% in the dark). Per depth, as the surface differs.
for (const rung of RUNGS) {
  const rules = moded(rung.at, (mode) => {
    const step = rung.steps[mode][rung.depth]!;
    return {
      '--bl-list-selected': mixColors(
        step.surface,
        step.theme.colors.text,
        step.theme.isDark ? 0.09 : 0.06,
      ),
    };
  });
  needs(['bl-list', ...rung.needs], rules);
}
// Buttons: each style and tone, on each surface depth (a button's palette reads what it sits on).
for (const style of BUTTON_STYLES) {
  for (const tone of TONES) {
    const key = `${style}-${tone}`;
    const paints = (rungs: typeof RUNGS) =>
      rungs
        .map(({ at, steps, depth }) =>
          moded(at, (mode) => {
            const step = steps[mode][depth]!;
            // The glass styles are a button on glass (`render.tsx`'s `GLASS_STYLES`): `glass` the
            // `subtle` ink over the glass's own fill, `glassProminent` a `solid` fill tinting it.
            const appearance =
              style === 'glass' ? 'subtle' : style === 'glassProminent' ? 'solid' : style;
            // A button is a surface one step up (`Button.web.tsx`'s `resolveSurfaceLayer`): its palette
            // reads that layer's fill.
            const layer = resolveSurfaceLayer(step.theme, step.surface, step.level);
            const palette = resolveButtonPalette(
              appearance,
              step.theme,
              tone,
              undefined,
              layer.fill,
              'surface',
            );
            // On glass the glass casts no button shadow of its own.
            if (style === 'glass') palette.shadow = false;
            return {
              [`--bl-b-${key}`]: palette.rest.background,
              [`--bl-b-${key}-fg`]: palette.rest.foreground,
              [`--bl-b-${key}-bd`]: palette.rest.border,
              [`--bl-b-${key}-bw`]: `${palette.borderWidth}px`,
              [`--bl-b-${key}-h`]: palette.hover.background,
              [`--bl-b-${key}-a`]: palette.active.background,
              [`--bl-b-${key}-d`]: palette.disabled.background,
              [`--bl-b-${key}-dfg`]: palette.disabled.foreground,
              [`--bl-b-${key}-sh`]: palette.shadow ? BUTTON_SHADOW[mode] : 'none',
            };
          }),
        )
        .join('\n');
    const rules = paints(RUNGS.filter((rung) => rung.needs.length === 0));
    const cls = `.bl-button.bl-button-${style}.bl-tone-${tone}`;
    needs(
      ['bl-button', style, tone],
      `${rules}\n${cls}{--bl-btn-bg:var(--bl-b-${key});--bl-btn-fg:var(--bl-b-${key}-fg);--bl-btn-bd:var(--bl-b-${key}-bd);--bl-btn-bw:var(--bl-b-${key}-bw);--bl-btn-h:var(--bl-b-${key}-h);--bl-btn-a:var(--bl-b-${key}-a);--bl-btn-d:var(--bl-b-${key}-d);--bl-btn-dfg:var(--bl-b-${key}-dfg);--bl-btn-sh:var(--bl-b-${key}-sh)}`,
    );
    // On a dialog's panel: its rungs, after the page's.
    needs(
      ['bl-dialog', 'bl-button', style, tone],
      paints(RUNGS.filter((rung) => rung.needs.length > 0)),
    );
  }
}
// An inverted button (`.inverted()`): Bloom's `inverted`, the page's reading pair turned over (the
// text colour its fill, the background its label: `Button.web.tsx`'s `colors`), whatever its tone.
for (const style of BUTTON_STYLES.filter((s) => s !== 'glass' && s !== 'glassProminent')) {
  const key = `${style}-inverted`;
  const paints = (rungs: typeof RUNGS) =>
    rungs
      .map(({ at, steps, depth }) =>
        moded(at, (mode) => {
          const step = steps[mode][depth]!;
          const layer = resolveSurfaceLayer(step.theme, step.surface, step.level);
          const palette = resolveButtonPalette(
            style,
            step.theme,
            'neutral',
            { background: step.theme.colors.text, foreground: step.theme.colors.background },
            layer.fill,
            'surface',
          );
          return {
            [`--bl-b-${key}`]: palette.rest.background,
            [`--bl-b-${key}-fg`]: palette.rest.foreground,
            [`--bl-b-${key}-bd`]: palette.rest.border,
            [`--bl-b-${key}-bw`]: `${palette.borderWidth}px`,
            [`--bl-b-${key}-h`]: palette.hover.background,
            [`--bl-b-${key}-a`]: palette.active.background,
            [`--bl-b-${key}-d`]: palette.disabled.background,
            [`--bl-b-${key}-dfg`]: palette.disabled.foreground,
            [`--bl-b-${key}-sh`]: palette.shadow ? BUTTON_SHADOW[mode] : 'none',
          };
        }),
      )
      .join('\n');
  const cls = `.bl-button.bl-button-${style}.bl-button-inverted`;
  needs(
    ['bl-button-inverted', style],
    `${paints(RUNGS.filter((rung) => rung.needs.length === 0))}\n${cls}{--bl-btn-bg:var(--bl-b-${key});--bl-btn-fg:var(--bl-b-${key}-fg);--bl-btn-bd:var(--bl-b-${key}-bd);--bl-btn-bw:var(--bl-b-${key}-bw);--bl-btn-h:var(--bl-b-${key}-h);--bl-btn-a:var(--bl-b-${key}-a);--bl-btn-d:var(--bl-b-${key}-d);--bl-btn-dfg:var(--bl-b-${key}-dfg);--bl-btn-sh:var(--bl-b-${key}-sh)}`,
  );
  needs(
    ['bl-dialog', 'bl-button-inverted', style],
    paints(RUNGS.filter((rung) => rung.needs.length > 0)),
  );
}
// Button sizes: Bloom's geometry (a pointer's; the touch target is the hit area, not the paint).
for (const size of spec.enums.controlSize as string[]) {
  const g = resolveButtonGeometry(size);
  needs(
    ['bl-button', size],
    `.bl-button-${size}{height:${g.height}px;padding:0 ${g.paddingHorizontal}px;gap:${g.gap}px;font-size:${g.fontSize}px;line-height:${g.lineHeight}px;font-weight:${g.fontWeight};letter-spacing:${g.letterSpacing ? `${g.letterSpacing}px` : 'normal'};--bl-btn-label-pad:${g.labelPaddingHorizontal}px}`,
  );
}

// Admonition (`admonition/Admonition.tsx`): its tone's subtle fill on the material, the solid
// border at 30%, the icon in the subtle ink. The fill is a wash designed to read over the surface
// it sits on (`SurfacePaint composite`): on the web it is composited onto that surface first, then
// tinted as an opaque fill is (`translucentTint`), so the material shows the colour the token
// reads as, not the filtered backdrop through its transparency. Per depth, as the surface differs.
const ADMONITION_TONES: Record<string, string> = {
  info: 'info',
  tip: 'success',
  warning: 'warning',
  error: 'error',
  apology: 'default',
};
for (const [type, tone] of Object.entries(ADMONITION_TONES)) {
  needs(
    ['bl-admonition', type],
    moded(atDepth(0), (mode) => {
      const colors = buildTheme(PRESET, mode).colors;
      const subtle = resolveAccentColors(colors, tone, 'subtle');
      return {
        [`--bl-adm-${type}-fg`]: subtle.foreground,
        [`--bl-adm-${type}-bd`]: resolveAccentColors(colors, tone, 'solid').border,
      };
    }) +
      `\n${RUNGS.filter((rung) => rung.needs.length === 0)
        .map(({ at, steps, depth }) =>
          moded(at, (mode) => {
            const step = steps[mode][depth]!;
            const subtle = resolveAccentColors(buildTheme(PRESET, mode).colors, tone, 'subtle');
            return {
              [`--bl-adm-${type}`]: translucentTint(compositeOnto(subtle.background, step.surface)),
            };
          }),
        )
        .join('\n')}` +
      `\n.bl-admonition-${type}{--bl-fill:var(--bl-adm-${type});--bl-adm-bd:var(--bl-adm-${type}-bd);color:var(--bl-adm-${type}-fg)}`,
  );
  needs(
    ['bl-dialog', 'bl-admonition', type],
    RUNGS.filter((rung) => rung.needs.length > 0)
      .map(({ at, steps, depth }) =>
        moded(at, (mode) => {
          const step = steps[mode][depth]!;
          const subtle = resolveAccentColors(buildTheme(PRESET, mode).colors, tone, 'subtle');
          return {
            [`--bl-adm-${type}`]: translucentTint(compositeOnto(subtle.background, step.surface)),
          };
        }),
      )
      .join('\n'),
  );
}
// Dialog (`dialog/Dialog.web.tsx`): its rules (`dialog.css`), and Bloom's display face
// (`fonts/tokens.ts`) for its titles, only on a page that draws one.
needs(
  ['bl-dialog'],
  [
    `:root{--bl-font-display:${fontFamilies.display}}`,
    moded(atDepth(0), (mode) => {
      const page = ladder[mode][0]!;
      return {
        // The panel: the floating material over the page's own fill.
        '--bl-dialog-fill': translucentTint(page.surface),
        // Its header's actions (`HeaderActions`' group): a surface a level up from the page.
        '--bl-dialog-action-fill': translucentTint(
          resolveSurfaceLayer(page.theme, page.surface, 1).fill,
        ),
      };
    }),
    minify(readFileSync(join(out, 'dialog.css'), 'utf8')),
  ].join('\n'),
);
// Checkbox (`checkbox/shared.tsx`): the empty box on the material, the marked one the accent's
// gradient with its inset highlight, the tick in the mark colour.
needs(
  ['bl-checkbox'],
  moded(atDepth(0), (mode) => {
    const theme = buildTheme(PRESET, mode);
    // `resolveCheckboxPaint` (checkbox/shared.tsx, which loads the haptics module): its fields.
    const { accent } = resolveButtonRamps(theme);
    const p = {
      surface: theme.colors.card,
      border: theme.colors.border,
      shadow: BUTTON_SHADOW[mode],
      gradient: [accent[500], accent[600]],
      gradientHover: [accent[400], accent[500]],
      markedShadow: `inset 0 2px 0 0 rgba(255, 255, 255, 0.25), inset 0 0 0 1px ${accent[500]}`,
      mark: theme.colors.primaryForeground,
      ring: accent[500],
      text: theme.colors.text,
      description: theme.colors.textSecondary,
    };
    return {
      '--bl-cb-surface': translucentTint(p.surface),
      '--bl-cb-border': p.border,
      '--bl-cb-shadow': p.shadow,
      '--bl-cb-marked': `linear-gradient(180deg, ${p.gradient[0]} 0%, ${p.gradient[1]} 100%)`,
      '--bl-cb-marked-hover': `linear-gradient(180deg, ${p.gradientHover[0]} 0%, ${p.gradientHover[1]} 100%)`,
      '--bl-cb-marked-shadow': p.markedShadow,
      '--bl-cb-mark': p.mark,
      '--bl-cb-ring': p.ring,
      '--bl-cb-text': p.text,
      '--bl-cb-description': p.description,
    };
  }),
);
// A select's trigger (`select/Select.web.tsx`): Bloom's menu palette, its fill on the material.
needs(
  ['bl-select'],
  moded(atDepth(0), (mode) => {
    const t = resolveMenuPalette(buildTheme(PRESET, mode)).trigger;
    const palette = resolveMenuPalette(buildTheme(PRESET, mode));
    return {
      '--bl-select-bg': translucentTint(t.background),
      '--bl-select-bg-hover': translucentTint(t.hoverBackground),
      '--bl-select-border': t.border,
      '--bl-select-border-hover': t.hoverBorder,
      '--bl-select-shadow': t.shadow,
      '--bl-select-text': palette.text,
      '--bl-select-chevron': t.chevron ?? palette.textSecondary ?? palette.text,
      '--bl-select-ring': t.ring,
      '--bl-select-ring-offset': t.ringOffset,
    };
  }),
);

// An anchored surface (`FloatingPanel`), a select's list and a menu open in: the menu palette's
// surface, edge shadow, row highlight and inks, and its rules (`floating.css`), only on a
// page that opens one.
needs(
  ['bl-floating'],
  [
    moded(atDepth(0), (mode) => {
      const palette = resolveMenuPalette(buildTheme(PRESET, mode));
      return {
        '--bl-menu-surface': translucentTint(palette.surface),
        '--bl-menu-shadow': palette.shadow,
        '--bl-menu-row': palette.rowHighlight,
        '--bl-menu-text': palette.text,
        '--bl-menu-text2': palette.textSecondary,
      };
    }),
    minify(readFileSync(join(out, 'floating.css'), 'utf8')),
  ].join('\n'),
);
// A select's list (`SelectContent`): its rules (`listbox.css`), only on a page that opens one.
needs(['bl-listbox'], minify(readFileSync(join(out, 'listbox.css'), 'utf8')));
// A menu (`DropdownMenu`): the menu palette's line and its disabled and negative inks, a radio
// row's dot, and its rows' rules (`menu.css`), only on a page that draws one.
needs(
  ['bl-menu'],
  [
    moded(atDepth(0), (mode) => {
      const theme = buildTheme(PRESET, mode);
      const palette = resolveMenuPalette(theme);
      return {
        '--bl-menu-border': palette.border,
        '--bl-menu-disabled': palette.textDisabled,
        '--bl-menu-destructive': palette.destructive,
        // A radio row's dot (`useRadioDotStyles`: the theme's foreground).
        '--bl-menu-dot': theme.colors.text,
      };
    }),
    minify(readFileSync(join(out, 'menu.css'), 'utf8')),
  ].join('\n'),
);
// A page's screen (`screen/ScreenBase.tsx`): its frame, its header (`PageHeader`, floating: the
// display face for its title, its controls' material) and Bloom's document scrollbar, whose thumb
// is the theme's tertiary ink (`ScrollAreaBar.web.tsx`), and its rules (`screen.css`).
needs(
  ['bl-screen'],
  [
    `:root{--bl-font-display:${fontFamilies.display}}`,
    moded(atDepth(0), (mode) => {
      const page = ladder[mode][0]!;
      return {
        '--bl-scrollbar': buildTheme(PRESET, mode).colors.textTertiary,
        // The header's controls (`PageHeader`'s floating islands): a surface over the page, which
        // is level 0 (a dialog's panel is level 1, so its header's are a level up from it).
        '--bl-ph-control-fill': translucentTint(
          resolveSurfaceLayer(page.theme, page.surface, page.level).fill,
        ),
      };
    }),
    minify(readFileSync(join(out, 'screen.css'), 'utf8')),
  ].join('\n'),
);
// A shell (`app-shell/AppShell.tsx`): its frame and panels (`shell.css`), and its panel's paint, a
// material baked in the flow (`--bloom-surface-baked-body`), what the page in it publishes (its
// header's scroll edge) and its header's controls, a surface over the panel.
needs(
  ['bl-shell'],
  [
    moded(inPanel(0), (mode) => {
      const panel = panelLadder[mode][0]!;
      return {
        '--bloom-surface-baked-body': cssRgb(panel.body),
        '--bl-panel-surface': panel.surface,
        '--bl-panel-control-fill': translucentTint(
          resolveSurfaceLayer(panel.theme, panel.surface, panel.level).fill,
        ),
      };
    }),
    minify(readFileSync(join(out, 'shell.css'), 'utf8')),
  ].join('\n'),
);
// Avatar (`avatar/Avatar.tsx`): each tint's disc and initials (`resolveAvatarTint`, the letter walked
// along its ramp until it clears AA), and the colour a photo's shape shows until it arrives (the
// theme's `backgroundTertiary`), only on a page that draws one.
needs(
  ['bl-avatar'],
  moded(atDepth(0), (mode) => {
    const theme = buildTheme(PRESET, mode);
    const vars: Record<string, string> = {
      '--bl-avatar-loading': theme.colors.backgroundTertiary,
    };
    for (const tint of spec.enums.avatarColor as string[]) {
      const { background, foreground } = resolveAvatarTint(theme, tint);
      vars[`--bl-avatar-${tint}`] = background;
      vars[`--bl-avatar-${tint}-fg`] = foreground;
    }
    return vars;
  }),
);
// Sparkline (`chart-cards/primitives/Sparkline.tsx`): each tone's line. `accent` is the chart
// palette's sixth hue, `positive` and `negative` the success and error inks, `neutral` the chart
// card palette's tertiary text over the surface it sits on (per depth).
needs(
  ['bl-sparkline'],
  [
    moded(atDepth(0), (mode) => {
      const theme = buildTheme(PRESET, mode);
      const palette = resolveChartCardPalette(theme, ladder[mode][0]!.surface);
      return {
        '--bl-spark-accent': chartHueTone(theme, 6).activeColor,
        '--bl-spark-positive': palette.positive.foreground,
        '--bl-spark-negative': palette.negative.foreground,
      };
    }),
    ...DEPTHS.map((depth) =>
      moded(atDepth(depth), (mode) => ({
        '--bl-spark-neutral': resolveChartCardPalette(
          buildTheme(PRESET, mode),
          ladder[mode][depth]!.surface,
        ).textTertiary,
      })),
    ),
  ].join('\n'),
);
// A text field and a search (`text-field/TextField.tsx`, `search/Search.tsx`): the input palette
// for the surface the field is on (`resolveTextFieldPalette`), on each rung. Its fill is the
// material composited onto that surface (`SurfacePaint composite`), as an admonition's; its quiet
// placeholder reads the material's body at the size's own inset; its plain buttons (the reveal
// eye, the clear ✕) are a neutral plain button's palette a surface up (`Button.web.tsx`).
const TEXT_FIELD_SIZES = spec.enums.controlSize as string[];
const textFieldPaint = (step: Step): Record<string, string> => {
  const geometry = textField.TEXT_FIELD_GEOMETRY;
  const insetOf = (size: string) =>
    Math.max(0, (geometry[size].height - textField.textFieldText(size).lineHeight) / 2);
  const p = textField.resolveTextFieldPalette(step.theme, step.surface, false, insetOf('md'));
  const layer = resolveSurfaceLayer(step.theme, step.surface, step.level);
  const action = resolveButtonPalette(
    'plain',
    step.theme,
    'neutral',
    undefined,
    layer.fill,
    'surface',
  );
  const vars: Record<string, string> = {
    '--bl-tf-bg': translucentTint(compositeOnto(p.background, step.surface)),
    '--bl-tf-bg-invalid': translucentTint(compositeOnto(p.backgroundInvalid, step.surface)),
    '--bl-tf-rest': p.restBorder,
    '--bl-tf-ring-hover': p.ringHover,
    '--bl-tf-ring-focus': p.ringFocus,
    '--bl-tf-text': p.text,
    '--bl-tf-text-disabled': p.textDisabled,
    '--bl-tf-ph-invalid': p.placeholderInvalid,
    '--bl-tf-icon': p.icon,
    '--bl-tf-icon-disabled': p.iconDisabled,
    '--bl-tf-icon-invalid': p.iconInvalid,
    '--bl-tf-hint': p.hint,
    '--bl-tf-action-fg': action.rest.foreground,
    '--bl-tf-action-h': action.hover.background,
    '--bl-tf-action-hfg': action.hover.foreground,
    '--bl-tf-action-a': action.active.background,
    '--bl-tf-action-dfg': action.disabled.foreground,
  };
  for (const size of TEXT_FIELD_SIZES) {
    vars[`--bl-tf-ph-${size}`] = textField.resolveTextFieldPalette(
      step.theme,
      step.surface,
      false,
      insetOf(size),
    ).placeholder;
  }
  return vars;
};
// Each size's geometry (`TEXT_FIELD_GEOMETRY`, `textFieldText`) and its reveal button's box and
// glyph (`revealGeometry`: 4 inside the shell's height, the icon size less where it crowds).
const textFieldSizes = TEXT_FIELD_SIZES.map((size) => {
  const { height, paddingHorizontal } = textField.TEXT_FIELD_GEOMETRY[size];
  const type = textField.textFieldText(size);
  const box = height - 8;
  const glyph = Math.min(textField.TEXT_FIELD_ICON_SIZE, box - 6);
  const inset = (box - glyph) / 2;
  return `.bl-tf-${size}{padding:0 ${paddingHorizontal}px;--bl-tf-ph:var(--bl-tf-ph-${size})}.bl-tf-${size}>.bl-tf-input{height:${height}px;font-size:${type.fontSize}px;line-height:${type.lineHeight}px;font-weight:${type.fontWeight}}.bl-tf-${size}>.bl-tf-reveal{margin-inline:${textField.TEXT_FIELD_TRAILING_GAP - inset}px ${-inset}px}.bl-tf-${size}>.bl-tf-reveal>.bl-tf-action{width:${box}px;height:${box}px;--bl-tf-glyph:${glyph}px}`;
});
needs(
  ['bl-tf'],
  [
    ...RUNGS.filter((rung) => rung.needs.length === 0).map(({ at, steps, depth }) =>
      moded(at, (mode) => textFieldPaint(steps[mode][depth]!)),
    ),
    `:root{--bl-tf-radius:${textField.TEXT_FIELD_RADIUS}px;--bl-tf-ring-w:${textField.TEXT_FIELD_RING_WIDTH}px;--bl-tf-rest-w:${textField.TEXT_FIELD_REST_BORDER_WIDTH}px;--bl-tf-inset:${textField.TEXT_FIELD_INPUT_INSET}px;--bl-tf-lead:${textField.TEXT_FIELD_LEADING_GAP}px;--bl-tf-trail:${textField.TEXT_FIELD_TRAILING_GAP}px;--bl-tf-icon-size:${textField.TEXT_FIELD_ICON_SIZE}px;--bl-tf-ms:${textField.TEXT_FIELD_TRANSITION_MS}ms}`,
    ...textFieldSizes,
  ].join('\n'),
);
needs(
  ['bl-dialog', 'bl-tf'],
  RUNGS.filter((rung) => rung.needs.length > 0)
    .map(({ at, steps, depth }) => moded(at, (mode) => textFieldPaint(steps[mode][depth]!)))
    .join('\n'),
);
// The glyphs the runtime draws, from Bloom's own icon components (`icons/remix`).
const GLYPHS: Record<string, string> = {
  info: 'RiInformationLine',
  tip: 'RiLightbulbLine',
  warning: 'RiAlertLine',
  error: 'RiForbidLine',
  apology: 'RiEmotionUnhappyLine',
};
// Bloom's icons are one path each (`createSinglePathSVG`), read from their source.
const glyphs: Record<string, string> = {};
for (const [name, component] of Object.entries(GLYPHS)) {
  const source = readFileSync(join(bloom, 'src/icons/remix', `${component}.tsx`), 'utf8');
  const path = source.match(/path:\s*'([^']+)'/)?.[1];
  if (!path) throw new Error(`${component}: no single path`);
  glyphs[name] = path;
}
const icons = `// Generated by scripts/dom/generate.ts from Bloom's icon components. Do not edit.\n/** Each glyph's path, in a 24-unit viewBox. */\nexport const GLYPHS: Readonly<Record<string, string>> = ${JSON.stringify(glyphs)};\n`;

const css = [
  "/* Generated by scripts/dom/generate.ts from Bloom's theme engine, its surface, button and switch paints, and nodes.css. Do not edit. */",
  // The page's scheme picks every `light-dark()` below: the system's, or the page's own
  // (`data-theme`, or the mode Bloom's theme bootstrap read from what the reader saved).
  `:root{color-scheme:light dark}:root:is(${LIGHT}){color-scheme:light}:root:is(${DARK}){color-scheme:dark}`,
  moded((root) => root, vars),
  // Bloom's one web material: a surface's tint over its backdrop, frosted, with its edge light.
  minify(surfaceMaterialCss('.bl-material', 'var(--bl-fill)')),
  // Baked in the flow, as Bloom bakes it: the body is the tint over the backdrop filtered, and
  // the edge light the same layer brightened, with no backdrop filter to run every frame. A
  // floating material (`bl-live`, over content that moves) keeps the live filter, and so does what
  // is on it (a dialog's controls: what is behind them moves with it).
  minify(`.bl-material:not(.bl-live, .bl-live *)::before,.bl-material:not(.bl-live, .bl-live *)::after{backdrop-filter:none;-webkit-backdrop-filter:none;background-color:var(--bl-backdrop);background-image:linear-gradient(var(--bl-fill),var(--bl-fill))}
.bl-material.bl-surface:not(.bl-live, .bl-live *)::before,.bl-material.bl-surface:not(.bl-live, .bl-live *)::after{background-color:var(--bl-own-backdrop)}
.bl-material:not(.bl-live, .bl-live *)::after{filter:var(--bloom-surface-highlight-filter)}`),
  ...parts,
  minify(readFileSync(join(out, 'nodes.css'), 'utf8')),
  '',
].join('\n');

/** The nodes' rules as one line each: whitespace around punctuation dropped (no `calc()` here). */
// CSS without its comments and spaces, but for a page-only part's `needs` and `end` markers, which
// `bloom build` prunes the stylesheet by (a part a page does not draw is left out of its bloom.css).
function minify(text: string): string {
  return (
    text
      .replace(/\/\*(?!needs:|end\*\/)[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*([{};:,>])\s*/g, '$1')
      // A combinator loses its spaces; a sum in `calc()` keeps them, or it is not a sum.
      .replace(/\s*\+\s*/g, (plus, at: number, all: string) => {
        let depth = 0;
        for (let i = 0; i < at; i++) depth += all[i] === '(' ? 1 : all[i] === ')' ? -1 : 0;
        return depth > 0 ? plus : '+';
      })
      .replace(/;}/g, '}\n')
      .trim()
  );
}

// Every glyph of Bloom's set that is one path (`createSinglePathSVG`), one export each, so a page
// carries the glyphs it draws: `Icon(.edit)` imports `RiEditLine` from here on the DOM.
const glyphExports: string[] = [];
for (const file of readdirSync(join(bloom, 'src/icons/remix')).sort()) {
  if (!file.endsWith('.tsx')) continue;
  const source = readFileSync(join(bloom, 'src/icons/remix', file), 'utf8');
  const name = file.slice(0, -4);
  const path = source.match(/createSinglePathSVG\(\{\s*path:\s*'([^']+)'/)?.[1];
  if (path) glyphExports.push(`export const ${name} = ${JSON.stringify(path)};`);
}
const glyphFile = `// Generated by scripts/dom/generate.ts from Bloom's icon set (src/icons/remix). Do not edit.\n// Each glyph's path, in a 24-unit viewBox.\n${glyphExports.join('\n')}\n`;

// The stylesheet as a module: `String.raw` keeps the CSS as it is, and bloomc reads it back between
// the template's quotes, so it holds neither a backtick nor `${`.
if (/`|\$\{/.test(css)) throw new Error('the stylesheet holds a backtick or `${`');
const styles = `// Generated by scripts/dom/generate.ts from Bloom's theme engine, its surface, button and switch paints, and nodes.css. Do not edit.\n/** The DOM runtime's stylesheet: the theme's variables (light and dark), the material, the baked paints and the nodes' rules. A part in a needs comment is one only some pages draw. */\nexport const STYLESHEET: string = String.raw\`${css}\`;\n`;

// An app's preset (`--css`): its stylesheet alone, for its build.
if (cssOut !== undefined) {
  writeFileSync(cssOut, css);
  process.exit(0);
}
// An avatar's outlines (`shapes/paths.ts`, `squircle-path.ts`: the shapes the spec names but the
// circle, which is a radius) and Bloom's default picture (`avatar/default-avatar.ts`).
const shapes: Record<string, readonly [string, number]> = {};
for (const name of spec.enums.shapeName as string[]) {
  if (name === 'circle') continue;
  if (name === 'squircle') shapes[name] = [SQUIRCLE_PATH, 1];
  else if (PATHS[name]) shapes[name] = [PATHS[name], PATH_VIEW_BOX];
  else throw new Error(`shapeName ${name}: no outline in shapes/paths.ts`);
}
const avatarType = [20, 24, 32, 40].map((side) => {
  const t = avatarInitialsType(side);
  return [side, t.fontSize, t.lineHeight, String(t.fontWeight), t.letterSpacing ?? 0];
});
const avatarFile = [
  "// Generated by scripts/dom/generate.ts from Bloom's shapes and its avatar. Do not edit.",
  "/** Each shape's outline and the side of its viewBox; a name not here is a circle. */",
  `export const SHAPES: Readonly<Record<string, readonly [string, number]>> = ${JSON.stringify(shapes)};`,
  "/** Bloom's default avatar picture, for a person with no photo, name or initials. */",
  `export const DEFAULT_AVATAR = ${JSON.stringify(DEFAULT_AVATAR_IMAGE.uri)};`,
  '/** The avatar rungs, in points. */',
  `export const AVATAR_SIZES: Readonly<Record<string, number>> = ${JSON.stringify(AVATAR_SIZES)};`,
  "/** The initials' type up to each disc (avatarInitialsType): [largest disc, size, leading, weight, tracking]. */",
  `export const AVATAR_TYPE: readonly (readonly [number, number, number, string, number])[] = ${JSON.stringify(avatarType)};`,
  '',
].join('\n');

// A text field's and a search's own words (Bloom's English catalogs: `TEXT_FIELD_MESSAGES`,
// `SEARCH_MESSAGES`, the common "Search").
const textFieldFile = [
  "// Generated by scripts/dom/generate.ts from Bloom's text field and search catalogs. Do not edit.",
  "/** The reveal button's names, the clear button's, and a search's default name (English). */",
  `export const TEXT_FIELD_WORDS = ${JSON.stringify({
    showPassword: TEXT_FIELD_MESSAGES.en.showPassword,
    hidePassword: TEXT_FIELD_MESSAGES.en.hidePassword,
    clearQuery: SEARCH_MESSAGES.en.clearQuery,
    search: COMMON_MESSAGES.en.search,
  })} as const;`,
  '',
].join('\n');

const outputs: [string, string][] = [
  [join(out, 'text-field.generated.ts'), textFieldFile],
  [join(out, 'avatar.generated.ts'), avatarFile],
  [join(out, 'glyphs.generated.ts'), glyphFile],
  [join(out, 'tokens.generated.ts'), ts],
  [join(out, 'icons.generated.ts'), icons],
  [join(out, 'styles.generated.ts'), styles],
];
if (process.argv.includes('--check')) {
  const stale = outputs.filter(([path, text]) => {
    try {
      return readFileSync(path, 'utf8') !== text;
    } catch {
      return true;
    }
  });
  if (stale.length > 0) {
    console.error(
      `stale: ${stale.map(([p]) => p).join(', ')}; run bun run generate:dom in packages/bloom-language`,
    );
    process.exit(1);
  }
} else {
  for (const [path, text] of outputs) writeFileSync(path, text);
}
