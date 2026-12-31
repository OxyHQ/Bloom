// Generates the DOM runtime's files from the sources every backend reads (ADR 0004):
//
// - `tokens.generated.ts`: the scales of `spec/language.json` the modifiers apply (space,
//   corner, type, weight, widths, lengths, opacity, z-index, turns and their anchors), each colour
//   role's CSS variable, and which of the DOM's node kinds take each built-in environment value
//   (`ENVIRONMENT_TAKERS`).
// - `styles.generated.ts`: the stylesheet (`STYLESHEET`, its CSS as a raw template literal, which
//   the compiler reads for `bloom build`'s `bloom.css`). The theme's variables, light and dark, from
//   the colour and paint engine (`src/paint-engine`: `buildScopeVars`); the one web material
//   and the paints the components compute, baked per surface depth (the page, a card on it, a card
//   on that…) from the same engine: the surface ladder (`resolveSurfaceLayer`,
//   `resolveSurfaceMaterial`), the button palettes (`resolveButtonPalette`), the switch's
//   (`resolveBloomColors`, `resolveSwitchOffPaint`); then the nodes' rules (`nodes.css`).
//   A part only some pages need is wrapped in `/*needs:a,b*/ … /*end*/`: the DOM build keeps
//   it when the bundle contains each requirement. A pipe separates alternatives within a requirement.
// - `structure.generated.ts` and the compiler's `preset_pages.generated.rs`.
//
// The colour and paint engine (`src/paint-engine`, recovered from the React kit) is the runtime's own source, read here and where the
// page runs, as are the Markdown parsers (`src/markdown-parser`) and the glyphs (`glyphs.ts`, `icons.ts`). So are the few values the
// kit computed that the engine does not hold (`inputs.json`: the motion tokens as CSS plays them, the web material's rules).
//
//   bun run generate:dom [--check]   (in runtime/web)
import {
  PROGRESSIVE_BOTTOM_EDGE_LENGTH,
  PROGRESSIVE_TOP_EDGE_TAIL,
  bottomEdgeEndRules,
  bottomEdgeFade,
  topEdgeFade,
} from '../../design-tokens/progressive-edge';
import { chromeStackRules } from '../../design-tokens/chrome-stack';
import { islandEdge, actionTransitionMS, controlSize } from '../../src/composer-bar.generated';
import { toolbarMediaRules } from '../../design-tokens/toolbar-media';
import { topInsetRules } from '../../design-tokens/top-edge-inset';
import { topEdgeScrollRules } from '../../design-tokens/top-edge-scroll';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { minify, ruleLines } from './minify';
import { VARIANT_PROPERTIES } from '../../src/variant-properties';
import { PREPAINT_VARS } from '../../src/theme-prepaint';

const here = import.meta.dir;
const bloom = join(here, '../../../..');
// The runtime's own files, published at `@oxy.so/bloom-language/dom`.
const out = join(here, '../../src');
const spec = JSON.parse(readFileSync(join(bloom, 'compiler/spec/language.json'), 'utf8'));
// The colour and paint engine: the runtime's own (`theme.ts` solves a preset or a seed with it where the page runs).
const engine = {
  ...(await import('../../src/paint-engine')),
  ...(await import('../../src/paint-engine/solve')),
};
const {
  buildScopeVars,
  buildTheme,
  resolveSurfaceLayer,
  surfaceInk,
  resolveSurfaceMaterial,
  compositeOnto,
  resolveSurfaceOptics,
  translucentTint,
  resolveButtonPalette,
  resolveButtonGeometry,
  resolveButtonRamps,
  resolveBloomColors,
  resolveSwitchOffPaint,
  filterColor,
  parseLook,
  resolveAccentColors,
  buttonMenuTint,
  tintedMenuSurface,
  resolveMenuPalette,
  fontFamilies,
  parseRgba,
  APP_COLOR_NAMES,
  paintDeclarations,
  textField,
} = engine;
const { domStyleParts, modeRules, scopedModes, LIGHT, DARK, ROOT } = await import(
  '../../src/paint'
);
const inputs = JSON.parse(readFileSync(join(here, 'inputs.json'), 'utf8')) as {
  readonly motion: Record<string, { readonly duration: number; readonly easing: string }>;
};
/**
 * The titles of the scale (`large-title`, `display-*`, `title-1` to `title-3`) are set in the display face; `headline`, `body`
 * and the captions in the text face. With a heading (`.bl-text[role=heading]`), the kit's rule for the display face whole.
 */
const isDisplayVariant = (variant: string): boolean =>
  variant.startsWith('large-title-') ||
  variant.startsWith('display-') ||
  /^title-[123]-/.test(variant);

const paintEngine = {
  resolveSurfaceLayer,
  surfaceInk,
  resolveSurfaceMaterial,
  compositeOnto,
  resolveSurfaceOptics,
  translucentTint,
  resolveButtonPalette,
  resolveButtonGeometry,
  resolveButtonRamps,
  resolveBloomColors,
  resolveSwitchOffPaint,
  filterColor,
  parseLook,
  resolveAccentColors,
  resolveMenuPalette,
  buttonMenuTint,
  tintedMenuSurface,
  fontFamilies,
  parseRgba,
  paintDeclarations,
  textField,
};
const scale = (name: string) =>
  // A rung named by its own value (`"6": 6`) is the number the modifier reads anyway: left out.
  Object.fromEntries(
    Object.entries(spec.scales[name] as Record<string, unknown>).filter(
      ([k, v]) => k !== '$comment' && String(v) !== k,
    ),
  );
/**
 * The roles no CSS variable of the theme holds (the spec's `null`), read from the surface the view
 * is on: the fill a container publishes (`--bloom-surface`, else the page's background) and the
 * level above it (`--bloom-surface-raised`, published beside it; else the page's card, as Bloom's
 * Card fills a card on the page).
 */
const SURFACE_READS: Readonly<Record<string, string>> = {
  page: 'var(--bloom-page)',
  surfaceFill: 'var(--bloom-surface, var(--bloom-page))',
  raisedFill: 'var(--bloom-surface-raised, var(--card))',
};
function surfaceRead(role: string): string {
  const css = SURFACE_READS[role];
  if (css === undefined)
    throw new Error(`the spec's colour role ${role} has no web value, and no surface reads it`);
  return css;
}
const colors = Object.fromEntries(
  Object.entries(spec.colors as Record<string, unknown>)
    .filter(([k, v]) => k !== '$comment' && Array.isArray(v))
    .map(([k, v]) => {
      const web = (v as [string, string | null])[1];
      const css =
        web == null
          ? surfaceRead(k)
          : web.startsWith('#') || web === 'transparent'
            ? web
            : `var(--${web})`;
      return [k, css];
    }),
);
// A semantic font provides its metrics to the whole subtree. Only a metric that differs
// at another weight needs a delta (today only title-3's line height does).
const fontRoles = new Map<string, Map<string, number[]>>();
for (const [step, metrics] of Object.entries(spec.typeRamp)) {
  if (!Array.isArray(metrics)) continue;
  const end = step.lastIndexOf('-');
  const family = step.slice(0, end);
  const weights = fontRoles.get(family) ?? new Map<string, number[]>();
  weights.set(step.slice(end + 1), metrics.slice(0, 3));
  fontRoles.set(family, weights);
}
const fontWeights = [
  ...new Set([...fontRoles.values()].flatMap((steps) => [...steps.keys()])),
].filter((weight) => weight !== 'regular');
const metricNames = ['size', 'leading', 'tracking'];
const fontMetrics = metricNames.map((name, index) => {
  const variants = fontWeights.filter((weight) =>
    [...fontRoles.values()].some(
      (steps) =>
        (steps.get(weight)?.[index] ?? steps.get('regular')![index]) !==
        steps.get('regular')![index],
    ),
  );
  const base = `var(--bl-ramp-${name})`;
  return {
    name,
    variants,
    css: variants.length
      ? `calc(${base} + ${variants.map((w) => `var(--bl-w-${w},0) * var(--bl-${w}-${name},0px)`).join(' + ')})`
      : base,
  };
});
/**
 * The `@font-face` rules of `"Inter Fallback"` and `"BlomusModernus Fallback"`, the second family of each stack
 * (`fontFamilies`): a system face (Arial or Roboto for Inter; Georgia or Noto Serif for BlomusModernus) scaled to the face's
 * average advance (`size-adjust`) and given its ascent and descent, measured from Bloom's files (`runtime/assets/fonts`) against
 * the system's over English text weighted by letter frequency, as Capsize and next/font measure them. Inter's numbers are
 * next/font's own (107.12% against Arial's 107.04% here).
 */
function fallbackFaces(): string[] {
  const face = (
    family: string,
    locals: readonly string[],
    weight: number,
    [size, ascent, descent]: readonly [number, number, number],
  ) =>
    `@font-face{font-family:"${family}";src:${locals.map((l) => `local("${l}")`).join(',')};font-weight:${weight};size-adjust:${size}%;ascent-override:${ascent}%;descent-override:${descent}%;line-gap-override:0%}`;
  return [
    face(
      'Inter Fallback',
      ['Arial', 'ArialMT', 'Roboto', 'Roboto-Regular'],
      400,
      [107.04, 90.5, 22.53],
    ),
    face(
      'BlomusModernus Fallback',
      ['Georgia', 'Noto Serif', 'NotoSerif-Regular'],
      400,
      [91.8, 103.05, 27.67],
    ),
    face(
      'BlomusModernus Fallback',
      ['Georgia Bold', 'Georgia-Bold', 'NotoSerif-Bold'],
      700,
      [80.1, 118.11, 31.71],
    ),
  ];
}
/**
 * Caveat, Bloom's handwritten face (`.font(.hand)`, `runtime/assets/fonts/Caveat-Variable.ttf`), then the system's cursive. Beside the
 * paint engine's `fontFamilies`, not in them: the engine's answers are held to a digest that names the palettes servers saved.
 */
const HAND_FACE = 'Caveat, cursive';
function fontRoleCss(): string {
  const roles = [...fontRoles].map(([role, steps]) => {
    const regular = steps.get('regular')!;
    const face = isDisplayVariant(`${role}-regular`) ? 'display' : 'sans';
    const properties = fontMetrics.flatMap(({ name, variants }, index) => [
      `--bl-ramp-${name}:${regular[index]}px`,
      ...variants.map(
        (weight) =>
          `--bl-${weight}-${name}:${(steps.get(weight)?.[index] ?? regular[index]) - regular[index]}px`,
      ),
    ]);
    return `[data-bl-font="${role}"]{--bl-text-face:var(--bloom-font-${face},${fontFamilies[face]});--bl-text-size:${fontMetrics[0]!.css};${properties.join(';')}}`;
  });
  const weights = [...new Set(fontMetrics.flatMap((m) => m.variants))];
  const [size, leading, tracking] = fontMetrics.map((m) => m.css);
  return [
    // Bloom's faces, once, at the root: Inter for the text, BlomusModernus for the titles, JetBrains Mono for code. Every
    // rule reads these (a text, a toolbar's title, a tab's label); a page that wants another face sets them, nothing else.
    `:where(:root){--bloom-font-sans:${fontFamilies.sans};--bloom-font-display:${fontFamilies.display};--bloom-font-mono:${fontFamilies.mono}}`,
    // The handwritten face (`.font(.hand)`), only on a page that names it: its `@font-face` and its file come with the root
    // token (the compiler's `font_faces` declares a face the stylesheet names), and the browser loads it when a text draws in it.
    `/*needs:hand*/:where(:root){--bloom-font-hand:${HAND_FACE}}/*end*/`,
    // Each face's fallback, a system face sized to the face's metrics: a text drawn before the face arrives (`font-display:
    // swap`) is as wide and as tall as it will be, so the swap moves nothing (`fallbackFaces`).
    ...fallbackFaces(),
    // The enclosing host may be a native-web View, whose own face is Arial.
    `.bl-text{font-family:var(--bl-text-face,var(--bloom-font-sans,${fontFamilies.sans}))}`,
    ...roles,
    // A text that is a heading (`.headingLevel(n)`, `.role(.header)`) is a title: the display face, whatever step of the
    // ramp it is set in, as the kit's `Text` set a heading (a face it names itself, `.font(.mono)`, is inline and wins).
    `.bl-text[role=heading]{--bl-text-face:var(--bloom-font-display,${fontFamilies.display})}`,
    `[data-bl-weight]{${weights.map((w) => `--bl-w-${w}:0`).join(';')}}`,
    ...weights.map((w) => `[data-bl-weight="${w}"]{--bl-w-${w}:1}`),
    `[data-bl-font],[data-bl-font] .bl-text{font-size:var(--bl-text-size,${size});line-height:var(--bl-text-leading,${leading});letter-spacing:${tracking};font-weight:var(--bl-text-weight,400)}`,
  ].join('\n');
}
const tokens = {
  space: scale('space'),
  hitSlop: scale('hitSlop'),
  breakpoint: scale('breakpoint'),
  corner: scale('corner'),
  fontSize: scale('fontSize'),
  leading: scale('leading'),
  tracking: scale('tracking'),
  weight: scale('weight'),
  borderWidth: scale('borderWidth'),
  length: scale('length'),
  opacity: scale('opacity'),
  shrink: scale('shrink'),
  alignment: scale('alignment'),
  flex: scale('flex'),
  iconSize: scale('iconSize'),
  zIndex: scale('zIndex'),
  rotation: scale('rotation'),
  scale: scale('scale'),
  anchor: scale('anchor'),
  duration: scale('duration'),
  // Each motion token as CSS plays it: its length in ms and one curve (a cubic-bezier, or a spring's closed form
  // sampled as `linear()` points), the same numbers the native backends take (`inputs.json`).
  motion: inputs.motion,
  colors,
};
// The node kinds the DOM draws (`src/nodes.ts`), by their constructors in the spec.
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
  'ButtonGroup',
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
  'TextField',
  'SecureField',
  'Search',
];
const domKinds = new Set(
  Object.entries(spec.nodes as Record<string, { constructors?: string[] }>)
    .filter(([, node]) => node.constructors?.some((c) => DOM_CONSTRUCTORS.includes(c)))
    .map(([kind]) => kind),
);
// The node kinds that take each environment value: they list its modifier (from its token set, or a wider one that holds all of it: a
// Button's `buttonSize` holds `controlSize`).
const enums = spec.enums as Record<string, string[]>;
const coversSet = (own: string, set: string) =>
  own === set ||
  (Array.isArray(enums[own]) && (enums[set] ?? []).every((t) => enums[own]!.includes(t)));
const specNodes = spec.nodes as Record<string, Record<string, unknown> & { modifiers: string[] }>;
/** An Avatar with no `.size` (`spec.nodes.avatar.defaults.size`): its token, and its diameter in points. */
const avatarDefault = (specNodes.avatar!.defaults as { size: string }).size;
const avatarDefaultDiameter = (spec.scales.avatarSize as Record<string, number>)[avatarDefault]!;
const ENVIRONMENT_TAKERS = Object.fromEntries(
  Object.entries(spec.environment.values as Record<string, { own: string; set?: string }>)
    .filter(([name]) => name !== '$comment')
    .map(([name, value]) => [
      name,
      {
        own: value.own,
        kinds: Object.entries(specNodes)
          .filter(
            ([kind, node]) =>
              kind !== '$comment' &&
              node.modifiers.includes(value.own) &&
              (value.set === undefined || coversSet(node[value.own] as string, value.set)),
          )
          .map(([kind]) => kind),
      },
    ]),
);
// Each built-in value: the modifier a node inside takes it as, and the DOM's kinds that take it.
const takers = Object.fromEntries(
  Object.entries(ENVIRONMENT_TAKERS as Record<string, { own: string; kinds: string[] }>).map(
    ([name, { own, kinds }]) => [name, { own, kinds: kinds.filter((k) => domKinds.has(k)) }],
  ),
);
const ts = `// Generated by scripts/dom/generate.ts from spec/language.json. Do not edit.\nexport const fontRoles: ReadonlySet<string> = new Set(${JSON.stringify([...fontRoles.keys()])});\n${Object.entries(
  tokens,
)
  .map(
    ([k, v]) =>
      `export const ${k}: Readonly<Record<string, ${k === 'colors' ? 'string' : k === 'motion' ? '{ readonly duration: number; readonly easing: string }' : k === 'flex' ? 'readonly [number, number | null, string | null]' : 'string | number'}>> = ${JSON.stringify(v)};\n`,
  )
  .join(
    '',
  )}/** Each built-in environment value: the modifier a node inside takes it as, and the kinds that take it. */\nexport const takers: Readonly<Record<string, { readonly own: string; readonly kinds: readonly string[] }>> = ${JSON.stringify(takers)};\n/** Each type role's regular size, line height and tracking in px (\`typeRamp\`): what a variant's \`v.font(.body)\` records. */\nexport const fontRamp: Readonly<Record<string, readonly [number, number, number]>> = ${JSON.stringify(Object.fromEntries([...fontRoles].map(([role, steps]) => [role, steps.get('regular')!.slice(0, 3)])))};\n/** The modifiers a variant (\`.when(c) { v in v… }\`) can change (\`variants.modifiers\`): the variant's recorder has a method for each (\`variants.ts\`). */\nexport const variantModifiers = ${JSON.stringify((spec.variants.modifiers as string[]).filter((m) => m !== '$comment'))} as const;\nexport type VariantModifier = (typeof variantModifiers)[number];\n/** The one backdrop behind every modal (\`spec.glass.scrim\`): its colour, the share of it over the page, the page's blur and saturation. */\nexport const scrim: { readonly color: string; readonly alpha: number; readonly blur: number; readonly saturation: number } = ${JSON.stringify(spec.glass.scrim)};\n/** Concentric corners (\`spec.scales.corner\`): a box inside another's padding rounds by the outer radius less the padding, never below none; a pill (\`full\`) stays a pill. Android's and iOS's \`concentric\` are the same rule. */\nexport const concentric = (outer: number, inset: number): number => (outer >= ${spec.scales.corner.full} ? outer : Math.max(0, outer - inset));\n/** An Avatar's diameter with no \`.size\` (\`spec.nodes.avatar.defaults.size\`, \`${avatarDefault}\`): Android's and iOS's \`avatarDefaultSize\` are the same rung. */\nexport const avatarDefaultSize = ${avatarDefaultDiameter};\n/** A screensaver's numbers (\`spec.screensaver\`, \`docs/screensaver.mdx\`): the seconds without input before the app's host draws it when the app says none, and \`.burnInDrift()\`'s path (its reach in points, one loop in seconds). Android's \`ScreensaverSpec\` and iOS's are the same. */\nexport const screensaver = { idle: ${spec.screensaver.idle}, driftAmplitude: ${spec.screensaver.driftAmplitude}, driftPeriod: ${spec.screensaver.driftPeriod} } as const;\n/** A TV's numbers the D-pad's scrolls read (\`spec.tv\`, \`docs/tv.mdx\` §2): where a scroll holds the focused view, a share of its length from its top (\`.focusScrollAnchor(.third)\`), and the share of each side a TV may crop (the room \`.bottom\` leaves below it). Android's \`FocusLook.pivot\` and \`TvScreen.overscan\` are the same. */\nexport const tv = { focusPivot: ${spec.tv.focusPivot}, overscan: ${spec.tv.overscan} } as const;\n`;

const vars = (mode: 'light' | 'dark') =>
  Object.fromEntries(
    Object.entries(buildScopeVars('oxy', mode) as Record<string, string>).filter(
      // Every variable of the theme, the chart series' (`--chart-1` … `--chart-9-active`) too: the language's `chart1` … `chart9Active` roles.
      ([k]) => k.startsWith('--'),
    ),
  ) as Record<string, string>;

const domPaintSpec = Object.fromEntries(
  ['buttonStyle', 'tone', 'controlSize', 'buttonSize'].map((key) => [key, spec.enums[key]]),
);
const styleParts = (structureOnly = false) =>
  domStyleParts(
    {
      spec: domPaintSpec,
      theme: (mode: 'light' | 'dark') => buildTheme('oxy', mode),
      asset: (name: string) => minify(readFileSync(join(out, name), 'utf8')),
      structureOnly,
    },
    paintEngine,
  );
const componentRules = (structureOnly = false) =>
  [
    minify(
      `.bl-top-toolbar{--bl-reading-transition:${PROGRESSIVE_TOP_EDGE_TAIL}px;--bl-edge-fade:${topEdgeFade()}}.bl-screen-bottom-toolbar,.bl-bottom-bar{--bl-reading-transition:${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px;--bl-edge-fade:${bottomEdgeFade()}}`,
    ),
    // Where a top toolbar sits: the safe area it owes at the window's top, nothing in a panel that is a gap from the edge.
    minify(topInsetRules()),
    // A bottom toolbar's fade goes out as the end of the screen's scroll comes.
    minify(bottomEdgeEndRules()),
    // A top toolbar's `auto` edge arrives with the scroll: whole effect only once the page has scrolled 20px.
    minify(topEdgeScrollRules()),
    // The top chrome stack's fill: the toolbar and the member held under it fill as content goes under them, a page that pins a row (the runtime's `bl-dock-mark`).
    `/*needs:bl-dock-mark*/${minify(chromeStackRules())}/*end*/`,
    // A top toolbar over media (`.tone(.onImage)`): no edge while a video is under its row, its controls' glass kept; a title that waits for the scroll.
    `/*needs:bl-top-toolbar*/${minify(toolbarMediaRules())}/*end*/`,
    ...styleParts(structureOnly),
    // The portable chat editor, accessory and detached toolbar controls share one edge.
    minify(
      `:where(:root){--bl-control-island:${islandEdge}px;--bl-control-inset:${controlSize}px;--bl-island-motion:${actionTransitionMS}ms}`,
    ),
    minifyNodes(readFileSync(join(out, 'nodes.css'), 'utf8')),
    variantRules(),
    fontRoleCss(),
    '',
  ].join('\n');

/**
 * `nodes.css` with each `/*needs:a,b*\/ … /*end*\/` part (the rules of one node, which the DOM build keeps only for a page
 * that draws it) minified on its own and kept inside its markers: the minifier drops comments, and with them the markers.
 */
function minifyNodes(css: string): string {
  let out = '';
  let last = 0;
  for (const part of css.matchAll(/\/\*needs:([^*]+)\*\/([\s\S]*?)\/\*end\*\//g)) {
    out += `${minify(css.slice(last, part.index))}\n/*needs:${part[1]}*/${minify(part[2]!)}/*end*/\n`;
    last = part.index + part[0].length;
  }
  return out + minify(css.slice(last));
}

/**
 * `.when(.lg) { v in … }` (`variants.ts`): per breakpoint, a rule for each property a variant can set, in the
 * breakpoint's min-width media query, reading the custom property the element holds (`--bl-v-lg-width`) and
 * `!important`, so it outranks the chain's own inline value. Each breakpoint is a part a page keeps when it
 * draws a variant (`bl-when`, its class) and names the breakpoint (the string `"lg"` in its bundle).
 */
function variantRules(): string {
  const breakpoints = spec.scales.breakpoint as Record<string, number | string>;
  const media = Object.entries(breakpoints)
    .filter(([, width]) => typeof width === 'number')
    .map(([name, width]) => {
      const rules = VARIANT_PROPERTIES.map(
        (property) =>
          `.bl-v-${name}-${property}{${property}:var(--bl-v-${name}-${property})!important}`,
      ).join('');
      return `/*needs:bl-when,${name}*/${minify(`@media (min-width:${width}px){${rules}}`)}/*end*/`;
    })
    .join('\n');
  return `${media}\n${stateRules()}`;
}

/**
 * `.when(.hovered) { v in … }`, `.focused`, `.pressed` and `.dark` (`variants.ts`): the same custom properties and classes as a
 * breakpoint's, under the state's selector in place of a media query. A state is the element's own: `:hover` (a pointer that
 * hovers), `:focus-visible` (a key's focus, never a click's), `:active`; the scheme is the theme's own roots, the system's
 * preference unless a mode is forced. Each state is a part a page keeps when it draws a variant and names the state.
 */
function stateRules(): string {
  const each = (name: string, selector: (cls: string) => string) =>
    VARIANT_PROPERTIES.map(
      (property) =>
        `${selector(`.bl-v-${name}-${property}`)}{${property}:var(--bl-v-${name}-${property})!important}`,
    ).join('');
  const part = (name: string, rules: string) => `/*needs:bl-when,${name}*/${minify(rules)}/*end*/`;
  return [
    part('hovered', `@media (hover:hover){${each('hovered', (c) => `${c}:hover`)}}`),
    part(
      'focused',
      each('focused', (c) => `${c}:focus-visible`),
    ),
    part(
      'pressed',
      each('pressed', (c) => `${c}:active`),
    ),
    // The scheme in scope, as `color-scheme` cascades: a view's own (`.colorScope`, `data-bloom-scheme`) is the root of its own `@scope`, which stops at
    // the next view with one, so the nearest wins; the page's forced mode, else the system's, holds only where no view says otherwise.
    part(
      'dark',
      `@media (prefers-color-scheme:dark){@scope (:root:not(${LIGHT},[data-bloom-scheme])) to ([data-bloom-scheme]){${each('dark', (c) => c)}}}` +
        `@scope (:root:is(${DARK},.dark):not([data-bloom-scheme])) to ([data-bloom-scheme]){${each('dark', (c) => c)}}` +
        `@scope ([data-bloom-scheme=dark]) to ([data-bloom-scheme]){${each('dark', (c) => c)}}`,
    ),
  ].join('\n');
}

/**
 * Bloom's one glass, per scheme (`spec.glass`, ADR 0017): the numbers Android's recipe draws with, as the CSS filters `.bl-glass` draws with
 * (`nodes.css`). A filter is a chain of CSS's own: the levels and the roll-off become `contrast` and `brightness`, and the saturation the
 * recipe keeps on the colour after its levels becomes `saturate` before them.
 */
export function glassVars(mode: 'light' | 'dark'): Record<string, string> {
  const glass = spec.glass;
  const g = glass[mode] as {
    blur: number;
    saturation: number;
    black: number;
    white: number;
    rollOff: number;
    veil: number;
    step: number;
    rimAlpha: number;
  };
  const n = (x: number) => String(Math.round(x * 10000) / 10000);
  // Android's createBlurEffect(radius) is a Gaussian of sigma 0.57735 radius + 0.5 device px; half a device px is about 0.2 CSS px.
  const sigma = (dp: number) => n(Math.round((0.57735 * dp + 0.2) * 10) / 10);
  // The roll-off holds a bright backdrop back (luminance l becomes l(1 - r·l)): over [0, 1] that is the line (1 - r)·l + r/6, then the levels.
  const slope = (g.white - g.black) * (1 - g.rollOff);
  const offset = g.black + ((g.white - g.black) * g.rollOff) / 6;
  // A line a·x + b is contrast(a / (a + 2b)) then brightness(a + 2b); what the recipe saturates after it is saturated before by as much more.
  const line = (a: number, b: number) =>
    `contrast(${n(a / (a + 2 * b))}) brightness(${n(a + 2 * b)})`;
  const v = glass.rim.vibrance as { gain: number; saturation: number; lift: number };
  // The light falls from above and below: on a circle it reaches the rim's side light (rimAlpha) a share t down from the top, with the light's
  // spread (80° each way, Android's): (1 - cos 80°)(1 - rimAlpha) / 2.
  const stop = ((1 - Math.cos((80 * Math.PI) / 180)) * (1 - g.rimAlpha)) / 2;
  return {
    '--glass-body': `blur(${sigma(g.blur)}px) saturate(${n(g.saturation / slope)}) ${line(slope, offset)}`,
    '--glass-veil': n(g.veil),
    // The veil's colour: the background moved toward the foreground by the step (one surface step above the page in light).
    '--glass-step': `${n(g.step * 100)}%`,
    '--glass-tinted-veil': n(glass.tinted.veil),
    '--glass-overlay-veil': n(glass.overlay[mode].veil),
    // A floating panel's body: the same filter under its own, wider blur (`spec.glass.overlay.blur`), so the text behind it does not read.
    '--glass-overlay-body': `blur(${sigma(glass.overlay.blur)}px) saturate(${n(g.saturation / slope)}) ${line(slope, offset)}`,
    '--glass-rim': `saturate(${n(v.saturation)}) ${line(v.gain, v.lift)}`,
    '--glass-rim-width': `${n(glass.rim.width)}px`,
    '--state-hover': n(glass.state.hover),
    '--state-pressed': n(glass.state.pressed),
    '--glass-rim-alpha': n(g.rimAlpha),
    '--glass-rim-stop': `${n(stop * 100)}%`,
    '--scrim-color': `color-mix(in srgb, ${glass.scrim.color} ${n(glass.scrim.alpha * 100)}%, transparent)`,
    '--scrim-filter': `saturate(${n(glass.scrim.saturation)}) blur(${n(glass.scrim.blur)}px)`,
  };
}

/**
 * The same glass for the native runtimes (ADR 0015): `spec.glass` as Kotlin (`GlassTokens`, read by `GlassRecipe`, `GlassRenderer`,
 * `bloomGlass` and `OverlayBackdrop`) and as Swift (`GlassTokens`, read by `BloomBackdrop` and the material). The scrim's blur is a CSS
 * standard deviation; Android's window blur and `createBlurEffect` take a radius (sigma = 0.57735 radius + 0.5 device px, half a device px
 * about 0.2 dp).
 */
function nativeGlassTokens(): { kotlin: string; swift: string } {
  const glass = spec.glass;
  const f = (x: number) => `${Math.round(x * 10000) / 10000}f`;
  const recipe = (g: { saturation: number; black: number; white: number; rollOff: number }) =>
    `GlassRecipe(${f(g.saturation)}, ${f(g.black)}, ${f(g.white)}, ${f(g.rollOff)})`;
  const hex = glass.scrim.color.slice(1).toUpperCase();
  const scrimRadiusDp = Math.round(((glass.scrim.blur - 0.2) / 0.57735) * 10) / 10;
  const kotlin = `// Generated by runtime/web/scripts/dom/generate.ts from compiler/spec/language.json (spec.glass, ADR 0015). Do not edit.
package so.oxy.bloom.glassmenu.render

/** Bloom's one glass, the same numbers the web's \`--glass-*\` tokens are written from. */
object GlassTokens {
  /** The body's blur radius, dp (\`createBlurEffect\`). */
  const val BlurDp = ${f(glass.light.blur)}
  /**
   * The body: saturation, the levels and the roll-off; its veil is the theme's background moved [StepLight] or [StepDark] toward the
   * foreground, at [VeilLight] or [VeilDark].
   */
  val Light = ${recipe(glass.light)}
  val Dark = ${recipe(glass.dark)}
  const val VeilLight = ${f(glass.light.veil)}
  const val VeilDark = ${f(glass.dark.veil)}
  const val StepLight = ${f(glass.light.step)}
  const val StepDark = ${f(glass.dark.step)}
  /** A tinted glass's veil of its own colour. */
  const val TintedVeil = ${f(glass.tinted.veil)}
  /** A floating panel's glass (a menu, a popover, a hover card, a sheet, a dialog): the same glass, more opaque and more blurred. */
  const val OverlayBlurDp = ${f(glass.overlay.blur)}
  const val OverlayVeilLight = ${f(glass.overlay.light.veil)}
  const val OverlayVeilDark = ${f(glass.overlay.dark.veil)}
  /** The rim's light on the sides (full above and below). */
  const val RimAlphaLight = ${f(glass.light.rimAlpha)}
  const val RimAlphaDark = ${f(glass.dark.rimAlpha)}
  /** The scrim behind every modal: its colour at [ScrimAlpha] over the window blurred by [ScrimBlurDp]. */
  const val ScrimColor = 0xFF${hex}
  const val ScrimAlpha = ${f(glass.scrim.alpha)}
  const val ScrimBlurDp = ${f(scrimRadiusDp)}
  /** The scrim's saturation of what it covers (the web's \`--scrim-filter\`). */
  const val ScrimSaturation = ${f(glass.scrim.saturation)}
  /** What media sits on, the ink over it and its one scrim (\`spec.glass.media\`, the web's \`--media-*\`): every scheme the same. */
  const val MediaCanvas = 0xFF${glass.media.canvas.slice(1).toUpperCase()}
  const val MediaInk = 0xFF${glass.media.ink.slice(1).toUpperCase()}
  const val MediaScrimAlpha = ${f(glass.media.scrim)}
  /** A highlighted row or control: a layer of its content colour over the glass, at hover and pressed, never an opaque fill. */
  const val StateHover = ${f(glass.state.hover)}
  const val StatePressed = ${f(glass.state.pressed)}
  /** The soft wash over content (\`spec.glass.wash\`): the text colour in scope at this alpha. */
  const val WashAlpha = ${f(glass.wash)}
  /** A pressable view while it is pressed (\`spec.glass.washPressed\`): the text colour in scope at this alpha, over the view in its shape. */
  const val WashPressedAlpha = ${f(glass.washPressed)}
}
`;
  const d = (x: number) => String(Math.round(x * 10000) / 10000);
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(glass.scrim.color.slice(i, i + 2), 16));
  const mc = [1, 3, 5].map((i) => Number.parseInt(glass.media.canvas.slice(i, i + 2), 16));
  const swift = `// Generated by runtime/web/scripts/dom/generate.ts from compiler/spec/language.json (spec.glass, ADR 0015). Do not edit.

import SwiftUI

/// Bloom's one glass, the same numbers the web's \`--glass-*\` tokens and Android's \`GlassTokens\` are written from.
public enum GlassTokens {
  /// The veil over the body, light and dark: the theme's background moved \`stepLight\` or \`stepDark\` toward the foreground; a tinted
  /// glass's own.
  public static let veilLight: Double = ${d(glass.light.veil)}
  public static let veilDark: Double = ${d(glass.dark.veil)}
  public static let stepLight: Double = ${d(glass.light.step)}
  public static let stepDark: Double = ${d(glass.dark.step)}
  public static let tintedVeil: Double = ${d(glass.tinted.veil)}
  /// A floating panel's veil (a menu, a popover, a sheet, a dialog): the same glass, more opaque.
  public static let overlayVeilLight: Double = ${d(glass.overlay.light.veil)}
  public static let overlayVeilDark: Double = ${d(glass.overlay.dark.veil)}
  /// The scrim behind every modal: its colour at \`scrimAlpha\` over the page blurred \`scrimBlur\` points.
  public static let scrimColor = Color(red: ${d(r! / 255)}, green: ${d(g! / 255)}, blue: ${d(b! / 255)})
  public static let scrimAlpha: Double = ${d(glass.scrim.alpha)}
  public static let scrimBlur: Double = ${d(glass.scrim.blur)}
  /// What media sits on and its one scrim (\`spec.glass.media\`, the web's \`--media-*\`): every scheme the same.
  public static let mediaCanvas: (red: Double, green: Double, blue: Double) = (${d(mc[0]! / 255)}, ${d(mc[1]! / 255)}, ${d(mc[2]! / 255)})
  public static let mediaScrimAlpha: Double = ${d(glass.media.scrim)}
  /// A highlighted row or control: a layer of its content colour over the glass, at hover and pressed, never an opaque fill.
  public static let stateHover: Double = ${d(glass.state.hover)}
  public static let statePressed: Double = ${d(glass.state.pressed)}
  /// The soft wash over content (\`spec.glass.wash\`): the text colour in scope at this alpha.
  public static let washAlpha: Double = ${d(glass.wash)}
  /// A pressable view while it is pressed (\`spec.glass.washPressed\`): the text colour in scope at this alpha, over the view in its shape.
  public static let washPressedAlpha: Double = ${d(glass.washPressed)}
}
`;
  return { kotlin, swift };
}
const native = nativeGlassTokens();

/**
 * Bloom's one spacing scale on Android and iOS (`spec.scales.space` and `spec.scales.corner`), and the concentric rule they share: a
 * corner inside a padding is the outer corner less the padding, never below none, and a pill stays a pill. The web's `tokens.generated.ts`
 * holds the same scales and `concentric`.
 */
function nativeScale(): { kotlin: string; swift: string } {
  const table = (name: string) =>
    Object.entries(spec.scales[name] as Record<string, unknown>).filter(
      (entry): entry is [string, number] => entry[0] !== '$comment' && typeof entry[1] === 'number',
    );
  const kotlinName = (token: string) => (/^\d/.test(token) ? `_${token}` : token);
  const kotlinObject = (name: string, doc: string, extra = '') =>
    `/** ${doc} */\nobject ${name[0]!.toUpperCase()}${name.slice(1)} {\n${table(name)
      .map(([token, value]) => `  val ${kotlinName(token)}: Dp = ${value}.dp\n`)
      .join('')}${extra}}\n`;
  const kotlin = `// Generated by runtime/web/scripts/dom/generate.ts from compiler/spec/language.json (spec.scales.space, spec.scales.corner, spec.nodes.avatar.defaults, the focus look, spec.tv, spec.screensaver). Do not edit.
@file:Suppress("ObjectPropertyName")

package so.oxy.bloom.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.tween
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

${kotlinObject('space', "Bloom's one spacing scale (`spec.scales.space`): its steps on a 4-point grid, then the sizes named by their value.")}
${kotlinObject(
  'corner',
  "A corner's radius (`spec.scales.corner`): the space scale's steps up to 2xl, then 3xl and full.",
  "  /** `.corner(.infinite)`: a capsule, the scale's `full` (`INFINITE_RADIUS`). */\n  val infinite: Dp = full\n",
)}
/** Concentric corners: a box inside another's padding rounds by the outer radius less the padding, never below none; a pill stays a pill. */
fun concentric(outer: Dp, inset: Dp): Dp = if (outer >= Corner.full) outer else (outer - inset).coerceAtLeast(0.dp)

/** An Avatar with no \`.size\` (\`spec.nodes.avatar.defaults.size\`): the web's and iOS's are the same rung. */
val avatarDefaultSize: AvatarSize = AvatarSize.${avatarDefault}

/**
 * The D-pad's focus look (\`docs/tv.mdx\`): a focused view grows by \`spec.scales.scale.focused\` and rings by
 * \`spec.scales.borderWidth.thick\`, on the \`select\` motion's spring (\`spec.motion.select\`: its response as a stiffness).
 */
object FocusLook {
  val scale: Float = ${spec.scales.scale.focused}f
  val ring: Dp = ${spec.scales.borderWidth.thick}.dp
  val dampingRatio: Float = ${spec.motion.select.dampingRatio}f
  val stiffness: Float = ${Number(((2 * Math.PI) / spec.motion.select.response) ** 2).toFixed(1)}f
  /** Where a scroll holds the focused view while keys drive the app (\`spec.tv.focusPivot\`): a share of its length from its leading edge. */
  val pivot: Float = ${spec.tv.focusPivot}f
}

/**
 * A TV's screen (\`spec.tv\`, \`docs/tv.mdx\` §2 and §3): the share of each side a TV may crop, the TV host's safe area; the opacity of a
 * section the page's scroll cuts.
 */
object TvScreen {
  val overscan: Float = ${spec.tv.overscan}f
  val partlyShown: Float = ${spec.tv.partlyShown}f
}

/**
 * The named motions the TV's own views play (\`spec.motion\`, \`spec.easing\`): a dimmed row's fade and a pushed screen's way in
 * (\`fade\`), the exit dialog's entrance and a pushed screen's way out (\`dismiss\`), the player's chrome coming in on a key (\`enter\`)
 * and fading away once the keys stop (\`recede\`), each its duration over its curve.
 */
object TvMotion {
${['fade', 'dismiss', 'enter', 'recede']
  .map(
    (name) =>
      `  val ${name}: TweenSpec<Float> = tween(${spec.motion[name].duration}, easing = CubicBezierEasing(${spec.easing[spec.motion[name].easing].map((n) => `${n}f`).join(', ')}))`,
  )
  .join('\n')}
}

/**
 * A skeleton's entrance (\`Skeleton\`, \`SkeletonGroup\`): it fades in on the \`fade\` motion (\`spec.motion.fade\`) as it first appears, its
 * layout whole from its first frame (only its opacity moves).
 */
object SkeletonMotion {
  val appear: TweenSpec<Float> = tween(${spec.motion.fade.duration}, easing = CubicBezierEasing(${spec.easing[spec.motion.fade.easing].map((n) => `${n}f`).join(', ')}))
}

/**
 * An item of a list coming and going (\`.transition(.reveal)\`, \`ItemPresence.kt\`): \`spec.motion\`'s \`reveal\` and \`revealFade\` as it comes,
 * \`conceal\` and \`concealFade\` as it goes, each its milliseconds and its curve, as the web's \`--motion-reveal\` and the rest.
 */
object ItemMotion {
${['reveal', 'revealFade', 'conceal', 'concealFade']
  .map(
    (name) =>
      `  const val ${name}: Int = ${spec.motion[name].duration}\n  val ${name}Easing: Easing = CubicBezierEasing(${spec.easing[spec.motion[name].easing].map((n) => `${n}f`).join(', ')})`,
  )
  .join('\n')}
}

/**
 * A pressable view's state layer (\`docs/interaction-states.mdx\`): the wash eases in and out under a pointer on the \`fade\` motion, and
 * the pressed wash on the \`press\` motion (\`spec.motion\`), as the web's \`--motion-fade\` and \`--motion-press\`.
 */
object StateMotion {
${['fade', 'press']
  .map(
    (name) =>
      `  val ${name}: TweenSpec<Float> = tween(${spec.motion[name].duration}, easing = CubicBezierEasing(${spec.easing[spec.motion[name].easing].map((n) => `${n}f`).join(', ')}))`,
  )
  .join('\n')}
}

/**
 * An engagement action's motions (\`Action\`'s \`.popOnActivate()\` and \`.rollCount()\`, \`spec.motion\`): the glyph's pop as a press turns it
 * on (\`pop\`) and its count's roll (\`roll\`), as the web's \`--motion-pop\` and \`--motion-roll\`; the pop dips to \`spec.scales.scale.dip\`
 * and swells to \`swell\`.
 */
object EngagementMotion {
${['pop', 'roll']
  .map(
    (name) =>
      `  val ${name}: TweenSpec<Float> = tween(${spec.motion[name].duration}, easing = CubicBezierEasing(${spec.easing[spec.motion[name].easing].map((n) => `${n}f`).join(', ')}))`,
  )
  .join('\n')}
  const val dip: Float = ${spec.scales.scale.dip}f
  const val swell: Float = ${spec.scales.scale.swell}f
}

/**
 * A screensaver's numbers (\`spec.screensaver\`, \`docs/screensaver.mdx\`): the seconds without input before the app's host draws it
 * when the app says none, and \`.burnInDrift()\`'s path, the points a view moves from its place and the seconds of one loop.
 */
object ScreensaverSpec {
  const val idle: Int = ${spec.screensaver.idle}
  val driftAmplitude: Dp = ${spec.screensaver.driftAmplitude}.dp
  const val driftPeriod: Int = ${spec.screensaver.driftPeriod}
}
`;
  const swift = `// Generated by runtime/web/scripts/dom/generate.ts from compiler/spec/language.json (spec.scales.corner, spec.nodes.avatar.defaults, spec.screensaver). Do not edit.

import CoreGraphics

/// Bloom's one spacing scale's rule for nested shapes (\`spec.scales.corner\`): the scales' values are \`Tokens\`'.
public enum Scale {
  /// A pill: the corner scale's \`full\`.
  public static let pill: CGFloat = ${spec.scales.corner.full}
  /// Concentric corners: a box inside another's padding rounds by the outer radius less the padding, never below none; a pill stays a pill.
  public static func concentric(_ outer: CGFloat, inset: CGFloat) -> CGFloat {
    outer >= pill ? outer : max(0, outer - inset)
  }
  /// An Avatar with no \`.size\` (\`spec.nodes.avatar.defaults.size\`): the web's and Android's are the same rung.
  public static let avatarDefaultSize: Tokens.AvatarSize = .${avatarDefault}
}

/// An engagement action's motions (\`Action\`'s \`.popOnActivate()\` and \`.rollCount()\`, \`spec.motion\`): each its seconds and its curve's
/// control points, as the web's \`--motion-pop\` and \`--motion-roll\`; the pop dips to \`spec.scales.scale.dip\` and swells to \`swell\`.
public enum EngagementMotion {
${['pop', 'roll']
  .map(
    (name) =>
      `  public static let ${name}: (duration: Double, curve: (Double, Double, Double, Double)) = (${spec.motion[name].duration / 1000}, (${spec.easing[spec.motion[name].easing].join(', ')}))`,
  )
  .join('\n')}
  public static let dip: CGFloat = ${spec.scales.scale.dip}
  public static let swell: CGFloat = ${spec.scales.scale.swell}
}

/// A screensaver's numbers (\`spec.screensaver\`, \`docs/screensaver.mdx\`): the seconds without input before the app's host draws it
/// when the app says none, and \`.burnInDrift()\`'s path, the points a view moves from its place and the seconds of one loop.
public enum ScreensaverSpec {
  public static let idle: Double = ${spec.screensaver.idle}
  public static let driftAmplitude: CGFloat = ${spec.screensaver.driftAmplitude}
  public static let driftPeriod: Double = ${spec.screensaver.driftPeriod}
}
`;
  return { kotlin, swift };
}
const scaleFiles = nativeScale();

/** A timed motion of `spec.motion` as a CSS transition's duration and curve (`160ms cubic-bezier(…)`). */
function motionCss(name: string): string {
  const motion = spec.motion[name] as { duration: number; easing: string };
  return `${motion.duration}ms cubic-bezier(${(spec.easing[motion.easing] as number[]).join(',')})`;
}

const pageMode = (root: string) =>
  `${root}{color-scheme:light dark}:root:is(${LIGHT}) ${root}{color-scheme:light}:root:is(${DARK},.dark) ${root}{color-scheme:dark}`;
const pageRules = [
  "/* Generated by scripts/dom/generate.ts from Bloom's theme engine and components. Do not edit. */",
  `:root{color-scheme:light dark}:root:is(${LIGHT}){color-scheme:light}:root:is(${DARK},.dark){color-scheme:dark}`,
  modeRules((root: string) => root, vars),
  modeRules((root: string) => root, glassVars, true),
  // A solid surface's edge (Surface, ADR 0015): the theme's border. An elevation is that hairline, never a shadow.
  ':root{--surface-hairline:var(--border)}',
  // What media sits on, its ink and its one scrim (`spec.glass.media`): every scheme the same.
  `:root{--media-canvas:${spec.glass.media.canvas};--media-ink:${spec.glass.media.ink};--media-scrim:color-mix(in srgb, ${spec.glass.media.canvas} ${spec.glass.media.scrim * 100}%, transparent)}`,
  // The soft wash over content (`spec.glass.wash`): the text colour in scope, so a colour scope or a view's own scheme makes its own.
  `:root,[data-bloom-scope],[data-bloom-scheme]{--wash:color-mix(in srgb, var(--foreground) ${spec.glass.wash * 100}%, transparent)}`,
  // A pressable view's states (`docs/interaction-states.mdx`): the wash under a pointer, `spec.glass.washPressed` while it is pressed, each
  // eased in on its motion (`spec.motion.fade`, `spec.motion.press`).
  `:root,[data-bloom-scope],[data-bloom-scheme]{--wash-pressed:color-mix(in srgb, var(--foreground) ${spec.glass.washPressed * 100}%, transparent)}`,
  // An engagement action's pop and its count's roll (`actions.ts`, `nodes.css`): `spec.motion.pop` and `spec.motion.roll`.
  `:root{--motion-fade:${motionCss('fade')};--motion-press:${motionCss('press')};--motion-pop:${motionCss('pop')};--motion-roll:${motionCss('roll')}}`,
  // An item of a list coming and going (`.transition(.reveal)`, `transition.ts`, `nodes.css`): `spec.motion.reveal`, `revealFade`, `conceal`
  // and `concealFade`.
  `:root{--motion-reveal:${motionCss('reveal')};--motion-reveal-fade:${motionCss('revealFade')};--motion-conceal:${motionCss('conceal')};--motion-conceal-fade:${motionCss('concealFade')}}`,
  minify(readFileSync(join(out, 'page.css'), 'utf8')),
  componentRules(),
].join('\n');
// A rule per line, whatever wrote it (`ruleLines`): the committed module merges the way nodes.css does.
const css = ruleLines(scopedModes(pageRules, ':root'));

// The stylesheet as a module: `String.raw` keeps the CSS as it is, and bloomc reads it back between
// the template's quotes, so it holds neither a backtick nor `${`.
if (/`|\$\{/.test(css)) throw new Error('the stylesheet holds a backtick or `${`');
const styles = `// Generated by scripts/dom/generate.ts from Bloom's theme engine, its surface, button and switch paints, and nodes.css. Do not edit.\n/** The DOM runtime's stylesheet: the theme's variables (light and dark), the material, the baked paints and the nodes' rules. A part in a needs comment is one only some pages draw. */\nexport const STYLESHEET: string = String.raw\`${css}\`;\n`;

const fallbackRoot = ':where([data-bloom-dom-palette="oxy"])';
const fallbackVars =
  pageMode(fallbackRoot) +
  scopedModes(
    modeRules((root: string) => root, vars),
    fallbackRoot,
  );
// What a page paints before any script runs, for a preset `App(colorPreset:)` names: the page's background and text in each scheme (`bloomc`'s site, the Android splash).
const hex = (color: string) => {
  const c = parseRgba(color);
  if (!c) throw new Error(`no colour: ${color}`);
  return `#${[c.r, c.g, c.b].map((v: number) => v.toString(16).padStart(2, '0')).join('')}`;
};
const presetPages = `// Generated by scripts/dom/generate.ts from Bloom's theme engine. Do not edit.
// What a page paints before any script runs, for a preset \`App(colorPreset:)\` names: [light background, dark background, light text, dark text].
pub const PRESET_PAGES: &[(&str, [&str; 4])] = &[
${(APP_COLOR_NAMES as string[])
  .map((name) => {
    const light = buildTheme(name, 'light').colors;
    const dark = buildTheme(name, 'dark').colors;
    return `    (${JSON.stringify(name)}, [${[light.background, dark.background, light.text, dark.text].map((c) => JSON.stringify(hex(c))).join(', ')}]),`;
  })
  .join('\n')}
];
// The other roles a preset's page paints before any script runs (the runtime's \`PREPAINT_VARS\`), as the head's prepaint reads them: a JSON object of
// each role's light and dark colour.
pub const PRESET_VARS: &[(&str, &str)] = &[
${(APP_COLOR_NAMES as string[])
  .map((name) => {
    const light = buildScopeVars(name, 'light') as Record<string, string>;
    const dark = buildScopeVars(name, 'dark') as Record<string, string>;
    const vars = Object.fromEntries(PREPAINT_VARS.map((role) => [role, [light[role], dark[role]]]));
    return `    (${JSON.stringify(name)}, ${JSON.stringify(JSON.stringify(vars))}),`;
  })
  .join('\n')}
];
`;

// The structural rules alone, a rule per line as the stylesheet is (`minify`).
const structure = ruleLines(
  componentRules(true)
    .replaceAll(ROOT, ':where([data-bloom-dom-palette])')
    .replace(/\/\*needs:[^*]+\*\/|\/\*end\*\//g, ''),
).replace(/\n\s*\n/g, '\n');
// Held as a plain template literal (its backslashes, backticks and `${` escaped), a line per rule: a constant a bundler drops where nothing
// reads it. A tagged template (`String.raw`) is a call, which a bundler keeps, and with it every class name of the sheet in the page's bundle,
// which then kept every node's CSS part (a page that draws no Skeleton shipped its rules); a chain of `+` is too deep for TypeScript's transformers.
const structureLiteral = `\`${structure.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\``;

// The presets' names and who may wear which, for the page's colour pickers (`theme.ts`' `colorPresetNames`): without the engine's solving.
const presetNamesFile = `// Generated by scripts/dom/generate.ts from the paint engine's presets (src/paint-engine/theme/color-presets.ts). Do not edit.
/** Every preset's name, in the registry's order. */
export const APP_COLOR_NAMES: readonly string[] = ${JSON.stringify(engine.APP_COLOR_NAMES)};
/** The presets only the account whose handle is their name may wear. */
export const HANDLE_COLOR_NAMES: readonly string[] = ${JSON.stringify(engine.HANDLE_COLOR_NAMES)};
/** The presets sold with a subscription. */
export const PREMIUM_COLOR_NAMES: readonly string[] = ${JSON.stringify(engine.PREMIUM_COLOR_NAMES)};
`;

const outputs: [string, string][] = [
  [join(out, 'color-preset-names.generated.ts'), presetNamesFile],
  [join(out, 'tokens.generated.ts'), ts],
  [
    join(bloom, 'runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt'),
    native.kotlin,
  ],
  [join(bloom, 'runtime/ios/Sources/BloomUI/Generated/GlassTokens.generated.swift'), native.swift],
  [join(bloom, 'runtime/android/so/oxy/bloom/ui/Scale.generated.kt'), scaleFiles.kotlin],
  [join(bloom, 'runtime/ios/Sources/BloomUI/Generated/Scale.generated.swift'), scaleFiles.swift],
  [join(out, 'styles.generated.ts'), styles],
  [join(bloom, 'compiler/crates/lang/src/preset_pages.generated.rs'), presetPages],
  [
    join(out, 'structure.generated.ts'),
    `// Generated by scripts/dom/generate.ts. Do not edit.\nexport const FALLBACK_TOKENS = ${JSON.stringify(fallbackVars)};\nexport const DOM_PAINT_SPEC = ${JSON.stringify(domPaintSpec)} as const;\nexport const DOM_STRUCTURE: string = ${structureLiteral};\n`,
  ],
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
      `stale: ${stale.map(([p]) => p).join(', ')}; run bun run generate:dom in runtime/web`,
    );
    process.exit(1);
  }
} else {
  for (const [path, text] of outputs) writeFileSync(path, text);
}
