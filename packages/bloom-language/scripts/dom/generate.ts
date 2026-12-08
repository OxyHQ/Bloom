// Generates the DOM runtime's files from the sources every backend reads (ADR 0004):
//
// - `tokens.generated.ts`: the scales of `spec/language.json` the modifiers apply (space,
//   corner, type, weight, widths, lengths, opacity, z-index, turns and their anchors), each colour
//   role's CSS variable, and which of the DOM's node kinds take each built-in environment value
//   (`ENVIRONMENT_TAKERS`).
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
import {
  PROGRESSIVE_BOTTOM_EDGE_LENGTH,
  PROGRESSIVE_EDGE_RADIUS,
  PROGRESSIVE_TOP_EDGE_TAIL,
  bottomEdgeEndRules,
  progressiveBottomEdgeMask,
  progressiveTopEdgeMask,
} from '../../../../src/design-tokens/progressive-edge';
import { toolbarDockRules } from '../../../../src/design-tokens/toolbar-dock';
import { topInsetRules } from '../../../../src/design-tokens/top-edge-inset';
import { topEdgeScrollRules } from '../../../../src/design-tokens/top-edge-scroll';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { minify } from './minify';
import { VARIANT_PROPERTIES } from '../../src/dom/variant-properties';

const here = import.meta.dir;
const bloom = join(here, '../../../..');
// The runtime's own files, published at `@oxy.so/bloom-language/dom`.
const out = join(here, '../../src/dom');
const spec = JSON.parse(
  readFileSync(join(bloom, 'packages/bloom-language/spec/language.json'), 'utf8'),
);
const src = (path: string) => import(join(bloom, 'src', path));
const { buildScopeVars } = await src('theme/color-scope/style-builder.ts');
const { buildTheme } = await src('theme/build-theme.ts');
const { domStyleParts, modeRules, scopedModes, LIGHT, DARK, ROOT, AUTO_DARK_ROOT, DARK_ROOT } =
  await import('../../src/dom/paint');
const { resolveSurfaceLayer } = await src('surface/use-surface-layer.ts');
const { resolveSurfaceMaterial } = await src('surface/resolve-surface-material.ts');
const { compositeOnto, resolveSurfaceOptics, surfaceOpticsVars, translucentTint } =
  await src('surface/shared.ts');

const { resolveButtonPalette, resolveButtonGeometry, resolveButtonRamps, BUTTON_SHADOW } =
  await src('button/shared.ts');
const { resolveBloomColors } = await src('appearance/colors.ts');
const { resolveSwitchOffPaint } = await src('switch/paint.ts');
const { filterColor, parseLook } = await src('surface/filter-color.ts');
const { resolveAccentColors } = await src('theme/accent-colors.ts');
const { buttonMenuTint } = await src('floating/menu-trigger-tint.ts');
const { tintedMenuSurface } = await src('floating/menu-surface-tint.ts');
const { resolveMenuPalette } = await src('floating/menu-palette.ts');
const { fontFamilies } = await src('fonts/tokens.ts');
const { MOTION } = await src('motion/tokens.ts');
const { cssCurve, timingOf } = await src('motion/timing.ts');
const { isDisplayVariant } = await src('typography/Typography.tsx');
const { parseRgba } = await src('theme/color-utils.ts');
const { APP_COLOR_NAMES } = await src('theme/color-presets.ts');

const textField = await src('text-field/shared.ts');
const { TEXT_FIELD_MESSAGES } = await src('text-field/messages.ts');
const { SEARCH_MESSAGES } = await src('search/messages.ts');
const { COMMON_MESSAGES } = await src('locale/common-messages.ts');

const { paintDeclarations } = await src('theme/paint.ts');
const paintEngine = {
  resolveSurfaceLayer,
  resolveSurfaceMaterial,
  compositeOnto,
  resolveSurfaceOptics,
  surfaceOpticsVars,
  translucentTint,
  resolveButtonPalette,
  resolveButtonGeometry,
  resolveButtonRamps,
  BUTTON_SHADOW,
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
const { surfaceMaterialCss } = await src('surface/web-material.ts');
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
    // The enclosing host may be a native-web View, whose own face is Arial.
    `.bl-text{font-family:var(--bl-text-face,var(--bloom-font-sans,${fontFamilies.sans}))}`,
    ...roles,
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
  anchor: scale('anchor'),
  duration: scale('duration'),
  // Each motion token as CSS plays it: its length in ms and one curve (a cubic-bezier, or a spring's closed form
  // sampled as `linear()` points), the same numbers Reanimated's CSS engine takes on native (`motion/timing.ts`).
  motion: Object.fromEntries(
    Object.entries(MOTION).map(([name, motion]) => {
      const timing = timingOf(motion as never);
      return [name, { duration: timing.duration, easing: cssCurve(timing.curve) }];
    }),
  ),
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
  'TextField',
  'SecureField',
  'Search',
];
const domKinds = new Set(
  Object.entries(spec.nodes as Record<string, { constructors?: string[] }>)
    .filter(([, node]) => node.constructors?.some((c) => DOM_CONSTRUCTORS.includes(c)))
    .map(([kind]) => kind),
);
// The runtime's tables only: a stylesheet alone (`--css`) needs none.
const { ENVIRONMENT_TAKERS } = await import(
  join(bloom, 'packages/bloom-language/src/generated/spec.generated.ts')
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
  )}/** Each built-in environment value: the modifier a node inside takes it as, and the kinds that take it. */\nexport const takers: Readonly<Record<string, { readonly own: string; readonly kinds: readonly string[] }>> = ${JSON.stringify(takers)};\n`;

const vars = (mode: 'light' | 'dark') =>
  Object.fromEntries(
    Object.entries(buildScopeVars('oxy', mode) as Record<string, string>).filter(
      ([k]) => k.startsWith('--') && !k.includes('chart'),
    ),
  ) as Record<string, string>;

// The glyphs the runtime draws, from Bloom's own icon components (`icons/remix`).
const GLYPHS: Record<string, string> = {
  chevronRight: 'RiArrowRightSLine',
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

const domPaintSpec = Object.fromEntries(
  ['buttonStyle', 'tone', 'controlSize'].map((key) => [key, spec.enums[key]]),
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
      `.bl-top-toolbar,.bl-screen-bottom-toolbar{--bl-progressive-edge-radius:${PROGRESSIVE_EDGE_RADIUS}px}.bl-top-toolbar{--bl-reading-transition:${PROGRESSIVE_TOP_EDGE_TAIL}px;--bl-progressive-edge-mask:${progressiveTopEdgeMask()}}.bl-screen-bottom-toolbar{--bl-reading-transition:${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px;--bl-progressive-edge-mask:${progressiveBottomEdgeMask()}}`,
    ),
    // Where a top toolbar sits: the safe area it owes at the window's top, nothing in a panel that is a gap from the edge.
    minify(topInsetRules()),
    // A bottom toolbar's fade goes out as the end of the screen's scroll comes.
    minify(bottomEdgeEndRules()),
    // A top toolbar's `auto` edge arrives with the scroll: whole effect only once the page has scrolled 20px.
    minify(topEdgeScrollRules()),
    // A top toolbar docks with the row pinned under it (its fill and its edge effect), a page that pins a row (the runtime's `bl-dock-mark`).
    `/*needs:bl-dock-mark*/${minify(toolbarDockRules())}/*end*/`,
    // Bloom's one web material: a surface's tint over its backdrop, frosted, with its edge light.
    minify(surfaceMaterialCss('.bl-material', 'var(--bl-fill)')),
    // Baked in the flow, as Bloom bakes it: the body is the tint over the backdrop filtered, and
    // the edge light the same layer brightened, with no backdrop filter to run every frame. A
    // floating material (`bl-live`, over content that moves) keeps the live filter, and so does what
    // is on it (a dialog's controls: what is behind them moves with it).
    minify(`.bl-material:not(.bl-live, .bl-live *)::before,.bl-material:not(.bl-live, .bl-live *)::after{backdrop-filter:none;-webkit-backdrop-filter:none;background-color:var(--bl-backdrop);background-image:linear-gradient(var(--bl-fill),var(--bl-fill))}
.bl-material.bl-surface:not(.bl-live, .bl-live *)::before,.bl-material.bl-surface:not(.bl-live, .bl-live *)::after{background-color:var(--bl-own-backdrop)}
.bl-material:not(.bl-live, .bl-live *)::after{filter:var(--bloom-surface-highlight-filter)}`),
    ...styleParts(structureOnly),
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
    part(
      'dark',
      `@media (prefers-color-scheme:dark){${each('dark', (c) => `${AUTO_DARK_ROOT} ${c}`)}}${each('dark', (c) => `${DARK_ROOT} ${c}`)}`,
    ),
  ].join('\n');
}

const pageMode = (root: string) =>
  `${root}{color-scheme:light dark}:root:is(${LIGHT}) ${root}{color-scheme:light}:root:is(${DARK},.dark) ${root}{color-scheme:dark}`;
const pageRules = [
  "/* Generated by scripts/dom/generate.ts from Bloom's theme engine and components. Do not edit. */",
  `:root{color-scheme:light dark}:root:is(${LIGHT}){color-scheme:light}:root:is(${DARK},.dark){color-scheme:dark}`,
  modeRules((root: string) => root, vars),
  minify(readFileSync(join(out, 'page.css'), 'utf8')),
  componentRules(),
].join('\n');
const css = scopedModes(pageRules, ':root');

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
// Social glyphs: a single path or several, the same viewBox and fill for each subpath.
const glyphStyles: Record<string, [number, number, string, string]> = {};
for (const file of readdirSync(join(bloom, 'src/icons/social')).sort()) {
  if (!file.endsWith('.tsx')) continue;
  const source = readFileSync(join(bloom, 'src/icons/social', file), 'utf8');
  const single = source.match(/createSinglePathSVG\(\{\s*path:\s*'([^']+)'/)?.[1];
  if (single) {
    glyphExports.push(`export const ${file.slice(0, -4)} = ${JSON.stringify(single)};`);
    // A glyph that is not a 24-unit fill (the heart is an 18-unit outline stroked 1.8 wide) carries its own geometry:
    // the path alone would draw it small and filled.
    const viewBox = Number(source.match(/viewBox:\s*'0 0 (\d+) \1'/)?.[1] ?? 24);
    const strokeWidth = Number(source.match(/strokeWidth:\s*([\d.]+)/)?.[1] ?? 0);
    const linecap = source.match(/strokeLinecap:\s*'(\w+)'/)?.[1] ?? 'butt';
    const linejoin = source.match(/strokeLinejoin:\s*'(\w+)'/)?.[1] ?? 'miter';
    if (viewBox !== 24 || strokeWidth > 0)
      glyphStyles[single] = [viewBox, strokeWidth, linecap, linejoin];
    continue;
  }
  const paths = source.match(/createMultiPathSVG\(\{\s*paths:\s*\[([\s\S]*?)\]/)?.[1];
  if (!paths) continue;
  const glyph = [...paths.matchAll(/'([^']+)'/g)].map((match) => match[1]).join(' ');
  if (glyph) glyphExports.push(`export const ${file.slice(0, -4)} = ${JSON.stringify(glyph)};`);
}
const glyphFile = `// Generated by scripts/dom/generate.ts from Bloom's icon set (src/icons/remix). Do not edit.\n// Each glyph's path, in a 24-unit viewBox.\n${glyphExports.join('\n')}\n`;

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
    close: COMMON_MESSAGES.en.close,
  })} as const;`,
  "/** The words the page's own controls say besides a text field's: a code block's copy button (English). */",
  `export const COMMON_WORDS = ${JSON.stringify({
    copy: COMMON_MESSAGES.en.copy,
    copied: COMMON_MESSAGES.en.copied,
  })} as const;`,
  '',
].join('\n');

// Bloom's colour and paint engine, bundled whole for the runtime: a view that names a preset or a seed of its own
// (`.colorPreset`, `.seed`) is drawn in a palette the engine solves where the page runs, by the very functions
// this script bakes the stylesheet from (`theme.ts`), so any of the 65 presets or any colour works, and a page
// that names none carries none of it.
const engineBundle = await Bun.build({
  entrypoints: [join(here, 'engine-entry.ts')],
  target: 'browser',
  format: 'esm',
  minify: false,
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
  plugins: [
    {
      // The engine reads `Platform` and little else of React Native; the web's own is react-native-web.
      name: 'react-native-web',
      setup(build) {
        build.onResolve({ filter: /^react-native$/ }, () => ({
          path: 'react-native',
          namespace: 'rn',
        }));
        build.onLoad({ filter: /.*/, namespace: 'rn' }, () => ({
          contents: 'export * from "react-native-web";',
          loader: 'js',
        }));
      },
    },
  ],
});
if (!engineBundle.success)
  throw new Error(`the engine did not bundle: ${engineBundle.logs.join('\n')}`);
const engineFile = `// Generated by scripts/dom/generate.ts from Bloom's colour and paint engine (scripts/dom/engine-entry.ts). Do not edit.\n${(await engineBundle.outputs[0]!.text()).replaceAll(/^\/\/ .*$/gm, '')}`;
const engineTypes = `// Generated by scripts/dom/generate.ts. Do not edit.\n// The types of paint-engine.generated.js: the module the React host reads.\nexport * from '@oxy.so/bloom/dom-paints';\n`;

// Bloom's Markdown parsers, bundled for `markdown.ts` (the React component's own, no React in them).
const markdownBundle = await Bun.build({
  entrypoints: [join(here, 'markdown-entry.ts')],
  target: 'browser',
  format: 'esm',
});
if (!markdownBundle.success)
  throw new Error(`the Markdown parsers did not bundle: ${markdownBundle.logs.join('\n')}`);
const markdownFile = `// Generated by scripts/dom/generate.ts from Bloom's Markdown parsers (scripts/dom/markdown-entry.ts). Do not edit.\n${(await markdownBundle.outputs[0]!.text()).replaceAll(/^\/\/ .*$/gm, '')}`;
const markdownTypes = `// Generated by scripts/dom/generate.ts. Do not edit.
// The types of markdown-parser.generated.js: the parsers of Bloom's \`Markdown\` (src/markdown/types.ts, without React).
export interface MarkdownInline {
  readonly type: 'text' | 'code' | 'emphasis' | 'strong' | 'delete' | 'link' | 'break';
  readonly value?: string;
  readonly url?: string;
  readonly label?: string;
  readonly children?: readonly MarkdownInline[];
}
export interface MarkdownListItem {
  readonly checked?: boolean;
  readonly children: readonly MarkdownBlock[];
}
export interface MarkdownBlock {
  readonly type: 'heading' | 'paragraph' | 'code' | 'quote' | 'list' | 'rule' | 'table';
  readonly level?: number;
  readonly text?: string;
  readonly language?: string;
  readonly code?: string;
  readonly children?: readonly MarkdownBlock[];
  readonly ordered?: boolean;
  readonly start?: number;
  readonly items?: readonly MarkdownListItem[];
  readonly align?: readonly (string | undefined)[];
  readonly header?: readonly string[];
  readonly rows?: readonly (readonly string[])[];
}
export interface MarkdownSegment {
  readonly source: string;
  readonly block: MarkdownBlock;
}
export function parseMarkdown(text: string, previous?: readonly MarkdownSegment[]): MarkdownSegment[];
export function parseInline(source: string, streaming?: boolean): MarkdownInline[];
`;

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
`;

const outputs: [string, string][] = [
  [join(out, 'markdown-parser.generated.js'), markdownFile],
  [join(out, 'markdown-parser.generated.d.ts'), markdownTypes],
  [join(out, 'text-field.generated.ts'), textFieldFile],
  [join(out, 'glyphs.generated.ts'), glyphFile],
  [join(out, 'tokens.generated.ts'), ts],
  [
    join(out, 'icons.generated.ts'),
    `${icons}/** The glyphs that are not a 24-unit fill, by path: [viewBox, stroke width, linecap, linejoin] (the own icons: the heart is an 18-unit outline stroked 1.8 wide). */\nexport const GLYPH_STYLES: Readonly<Record<string, readonly [number, number, string, string]>> = ${JSON.stringify(glyphStyles)};\n`,
  ],
  [join(out, 'styles.generated.ts'), styles],
  [join(out, 'paint-engine.generated.js'), engineFile],
  [
    join(bloom, 'packages/bloom-language-compiler/crates/lang/src/preset_pages.generated.rs'),
    presetPages,
  ],
  [join(out, 'paint-engine.generated.d.ts'), engineTypes],
  [
    join(out, 'structure.generated.ts'),
    `// Generated by scripts/dom/generate.ts. Do not edit.\nexport const FALLBACK_TOKENS = ${JSON.stringify(fallbackVars)};\nexport const DOM_PAINT_SPEC = ${JSON.stringify(domPaintSpec)} as const;\nexport const DOM_STRUCTURE = ${JSON.stringify(
      componentRules(true)
        .replaceAll(ROOT, ':where([data-bloom-dom-palette])')
        .replace(/\/\*needs:[^*]+\*\/|\/\*end\*\//g, '')
        .replace(/\n\s*\n/g, '\n'),
    )};\n`,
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
      `stale: ${stale.map(([p]) => p).join(', ')}; run bun run generate:dom in packages/bloom-language`,
    );
    process.exit(1);
  }
} else {
  for (const [path, text] of outputs) writeFileSync(path, text);
}
