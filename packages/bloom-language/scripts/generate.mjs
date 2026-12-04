#!/usr/bin/env node
/**
 * One spec, three outputs. `spec/language.json` is the Bloom language as data;
 * this script writes, from it:
 *
 * - `src/generated/spec.generated.ts`: the runtime's tables (scales, colour
 *   roles, layering, environment, modifier and node rules);
 * - `src/generated/web-sheet.generated.ts`: the web stylesheet, one atomic class
 *   per property and token value, written compactly (one template per property
 *   and the values filling it) for `src/web-classes.ts` to expand on the web;
 * - `../bloom-language-compiler/crates/compiler/src/spec.generated.rs`: the
 *   compiler's tables (every name it checks a chain against);
 * - `src/generated/sf-symbols.generated.ts`: each mapped Bloom icon's SF Symbol,
 *   by the icon component itself, for iOS's own components (imported only by
 *   `*.ios.tsx` files, so the icons it names reach no other platform's bundle).
 *
 * `--check` writes nothing and fails when a committed output differs, so CI
 * catches a spec edit whose outputs were not regenerated.
 *
 * The web declarations come from react-native-web's own style compiler, so a
 * class says exactly what react-native-web would have written inline for the
 * same style; only the logical edges (`paddingStart`…) are written as CSS
 * logical properties, which react-native-web leaves to per-render localisation.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FIELD_TYPES,
  NO_TOKEN,
  objectsOf,
  paramsOf,
  tokenSetsOf,
  typeFamiliesOf,
  withoutComment,
} from './token-sets.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, '..');
const compilerRoot = join(packageRoot, '../bloom-language-compiler');
const require = createRequire(join(packageRoot, '../../package.json'));
const { atomic } = require('react-native-web/dist/cjs/exports/StyleSheet/compiler');
const { preprocess } = require('react-native-web/dist/cjs/exports/StyleSheet/preprocess');

const spec = JSON.parse(readFileSync(join(packageRoot, 'spec/language.json'), 'utf8'));
const check = process.argv.includes('--check');

const { enums } = spec;
/** The enums the runtime reads as values (tokens.ts, choice-list.tsx): \`RUNTIME_ENUMS\`. */
const RUNTIME_ENUM_KEYS = ['appColorName', 'edge', 'fontFamily', 'insetPercent'];
for (const key of RUNTIME_ENUM_KEYS)
  if (!(key in enums)) throw new Error(`enums.${key}: no such enum`);
const scales = Object.fromEntries(
  Object.entries(spec.scales).map(([name, table]) => [name, withoutComment(table)]),
);
const objects = objectsOf(spec);
const typeRamp = withoutComment(spec.typeRamp);
const colors = withoutComment(spec.colors);
const modifiers = withoutComment(spec.modifiers);
/** Each modifier drawn by a feature family of its own, by family (`modifierFamilies`). */
const modifierFamilies = withoutComment(spec.modifierFamilies);
const modifierFamily = {};
for (const [family, kinds] of Object.entries(modifierFamilies)) {
  if (!existsSync(join(packageRoot, 'src/entries', `${family}.ts`)))
    throw new Error(`modifierFamilies.${family}: no entry src/entries/${family}.ts`);
  for (const kind of kinds) {
    if (!(kind in modifiers)) throw new Error(`modifierFamilies.${family}: ${kind} is no modifier`);
    if (modifierFamily[kind]) throw new Error(`modifierFamilies: ${kind} is in two families`);
    modifierFamily[kind] = family;
  }
}
const nodes = withoutComment(spec.nodes);
const glass = withoutComment(spec.glass);
const sfSymbols = withoutComment(spec.sfSymbols);
const easing = withoutComment(spec.easing);
const motion = withoutComment(spec.motion);
const loops = withoutComment(spec.loops);
// The parameters that take points besides their tokens: each one an object or a modifier's own set.
const pointParams = spec.points.params;
// The parameters that take a whole number written out besides their tokens: each a modifier's own set.
const numberParams = spec.numbers.params;
for (const kind of [...spec.reads.nothing, ...spec.reads.handlers])
  if (!(kind in modifiers)) throw new Error(`reads: ${kind} is no modifier`);
for (const kind of spec.reads.handlers)
  if (!spec.reads.nothing.includes(kind))
    throw new Error(`reads.handlers: ${kind} is not in reads.nothing`);
for (const kind of spec.reads.hostViews)
  if (!(kind in nodes)) throw new Error(`reads.hostViews: ${kind} is no node`);
for (const param of pointParams)
  if (
    !(param in objects) &&
    !Object.values(modifiers).some((params) => params.includes(param)) &&
    !Object.values(nodes).some((node) =>
      Object.values(node.params ?? {}).some((params) => params.includes(param)),
    )
  )
    throw new Error(`points: ${param} is no object and no modifier's parameter`);
for (const param of numberParams) {
  if (!(param in spec.enums) || !Object.values(modifiers).some((params) => params.includes(param)))
    throw new Error(`numbers: ${param} is no token set a modifier takes`);
  if (pointParams.includes(param)) throw new Error(`numbers: ${param} takes points already`);
}

/** A motion token with its easing resolved to its curve: a Bloom `MotionSpec`. */
const motionSpecs = Object.fromEntries(
  Object.entries(motion).map(([name, value]) => {
    if (value.response !== undefined) return [name, value];
    const curve = easing[value.easing];
    if (!curve) throw new Error(`motion ${name}: unknown easing ${value.easing}`);
    return [name, { duration: value.duration, easing: curve }];
  }),
);

/** A role's web value: its canonical CSS variable, or, for a colour the same in every theme, the colour. */
/** A role's web value; the surface fill has none (\`null\`): its leaf paints it. */
const webColor = (css) =>
  css === null ? null : css.startsWith('#') || css === 'transparent' ? css : `var(--${css})`;
/** The roles a class paints: every one with a web value. */
const classRoles = Object.keys(colors).filter((role) => colors[role][1] !== null);

const typeFamilies = typeFamiliesOf(typeRamp);

const HEADER =
  'GENERATED by packages/bloom-language/scripts/generate.mjs from spec/language.json. Do not edit.';

// ── The runtime's tables ─────────────────────────────────────────

function ts(value) {
  return JSON.stringify(value, null, 2);
}

const layerRank = {};
spec.layers.forEach((kinds, rank) => {
  for (const kind of kinds) layerRank[kind] = rank;
});

/** Items drawn by their parent, keyed by a parameter of their own rather than `.id()`. */
const KEYED_BY_PARAM = new Set(['sortableChip', 'dataColumn']);
const nodeModifiers = {};
/** Each node's own densities (a node that takes `.density()` lists Bloom's names for them). */
const nodeDensities = {};
for (const [kind, node] of Object.entries(nodes)) {
  const takesDensity = node.modifiers.includes('density');
  if (takesDensity !== Array.isArray(node.densities))
    throw new Error(`nodes.${kind}: a node lists densities exactly when it takes density()`);
  if (takesDensity) nodeDensities[kind] = node.densities;
  // `.id()` keys every node a view draws (a list's item, a branch): a node that
  // chains no universal modifiers lists it, but for a parent's item whose
  // identity is its own parameter (`SortableChip(key, …)`, `DataColumn(id, …)`).
  if (
    node.universal === false &&
    node.constructors.length > 0 &&
    !node.modifiers.includes('id') &&
    !KEYED_BY_PARAM.has(kind)
  )
    throw new Error(`nodes.${kind}: a node takes .id(); list "id" in its modifiers`);
  nodeModifiers[kind] =
    node.universal === false
      ? [...node.modifiers]
      : [...new Set([...spec.universal, ...node.modifiers])];
}

const tokenSetNames = new Set(Object.keys(tokenSetsOf(spec)));
/** Every parameter type a signature may name: the modifiers' own, a token set, an object, a view or a boolean. */
const paramTypes = new Set([
  ...Object.values(modifiers).flatMap((params) => params.map((param) => param.replace(/\?$/, ''))),
  ...tokenSetNames,
  ...Object.keys(objects),
  ...NO_TOKEN,
]);
const checkParams = (where, params) => {
  for (const param of params) {
    const name = param.replace(/\?$/, '');
    // `[dialogButton]`: a list of a typed object.
    const listed = /^\[(.+)\]$/.exec(name);
    if (listed ? !objects[listed[1]]?.fields : !paramTypes.has(name))
      throw new Error(`${where}: unknown parameter type ${param}`);
  }
};
for (const [name, object] of Object.entries(objects)) {
  for (const [key, type] of Object.entries(object.fields ?? {})) {
    const bare = type.replace(/\?$/, '');
    if (!FIELD_TYPES.includes(bare) && !tokenSetNames.has(bare))
      throw new Error(`objects.${name}.fields.${key}: unknown field type ${type}`);
  }
}
for (const [kind, node] of Object.entries(nodes)) {
  for (const [name, params] of Object.entries(node.params ?? {})) {
    if (!node.modifiers.includes(name))
      throw new Error(`nodes.${kind}.params.${name}: the node does not list .${name}()`);
    if (modifiers[name] === undefined)
      throw new Error(`nodes.${kind}.params.${name}: no such modifier`);
    checkParams(`nodes.${kind}.params.${name}`, params);
  }
}
const glassValue = withoutComment(spec.glassValue);
for (const [name, params] of Object.entries(glassValue)) checkParams(`glassValue.${name}`, params);

/** The node kinds that take each environment value: they list its modifier (from its token set). */
const environmentTakers = Object.fromEntries(
  Object.entries(withoutComment(spec.environment.values)).map(([name, value]) => [
    name,
    {
      own: value.own,
      kinds: Object.entries(nodes)
        .filter(
          ([, node]) =>
            node.modifiers.includes(value.own) &&
            (value.set === undefined || node[value.own] === value.set),
        )
        .map(([kind]) => kind),
    },
  ]),
);

const runtime = `// ${HEADER}
/* eslint-disable */

export const SPACE = ${ts(scales.space)} as const;
export const CORNER = ${ts(scales.corner)} as const;
export const FONT_SIZE = ${ts(scales.fontSize)} as const;
export const LEADING = ${ts(scales.leading)} as const;
/** Line heights carried over from apps, in px. */
export const LEADING_PX = ${ts(scales.leadingPx)} as const;
export const TRACKING = ${ts(scales.tracking)} as const;
/** Letter spacing carried over from apps, in px. */
export const TRACKING_PX = ${ts(scales.trackingPx)} as const;
export const WEIGHT = ${ts(scales.weight)} as const;
export const ICON_SIZE = ${ts(scales.iconSize)} as const;
export const AVATAR_SIZE = ${ts(scales.avatarSize)} as const;
export const OPACITY = ${ts(scales.opacity)} as const;
export const BORDER_WIDTH = ${ts(scales.borderWidth)} as const;
export const HIT_SLOP = ${ts(scales.hitSlop)} as const;
export const SHRINK = ${ts(scales.shrink)} as const;
/** Tailwind's flex utilities: [grow, shrink, basis], null where one writes none. */
export const FLEX = ${ts(withoutComment(scales.flex))} as const;
export const ALIGNMENT = ${ts(scales.alignment)} as const;
export const GLASS_OPACITY = ${ts(scales.glassOpacity)} as const;
export const DURATION = ${ts(scales.duration)} as const;
export const LENGTH = ${ts(scales.length)} as const;
export const Z_INDEX = ${ts(scales.zIndex)} as const;
export const SHADOW = ${ts(scales.shadow)} as const;
export const TEXT_SHADOW = ${ts(scales.textShadow)} as const;
export const SCALE = ${ts(scales.scale)} as const;
export const ROTATION = ${ts(scales.rotation)} as const;
/** The point a view scales and rotates about: its transform-origin. */
export const ANCHOR = ${ts(scales.anchor)} as const;
export const BREAKPOINT = ${ts(scales.breakpoint)} as const;

/** What a variant (\`when()\`) can change, and the web selector of each scheme and state condition. */
export const VARIANT_MODIFIERS = ${ts(spec.variants.modifiers)} as const;
export const VARIANT_SELECTORS = ${ts(withoutComment(spec.variants.selectors))} as const;
/** What a condition known as the view renders cannot make the chain's own (\`variants.held\`). */
export const NOT_HELD_MODIFIERS = ${ts(spec.variants.held.except)} as const;

/** What a scroll view's content view (\`.contentView(v => v…)\`) sets: the layout of one view. */
export const CONTENT_VIEW_MODIFIERS = ${ts(spec.contentView.modifiers)} as const;

/** Cubic-bezier curves by name. */
export const EASING = ${ts(easing)} as const;
/** Motion tokens as Bloom \`MotionSpec\`s: a duration and curve, or a spring. */
export const MOTION = ${ts(motionSpecs)} as const;
/** Keyframes that repeat forever: their frames, and the motion that plays one turn. */
export const LOOPS = ${ts(loops)} as const;

/** Bloom's type ramp: \`<family>-<weight>\` → [fontSize, lineHeight, letterSpacing, fontWeight]. */
export const TYPE_FAMILIES = ${ts(typeFamilies)} as const;
export const TYPE_RAMP = ${ts(typeRamp)} as const;

/** Colour roles: the theme colour each paints with on native, and its web value (its CSS variable, or a fixed colour). */
export const COLORS = ${ts(
  Object.fromEntries(
    Object.entries(colors).map(([role, [paint, css]]) => [role, { paint, web: webColor(css) }]),
  ),
)} as const;

/**
 * The enums the runtime reads as values. Every other enum is read only as a
 * type (\`typeof ENUMS.x\`): the whole table is \`spec-enums.generated.ts\`, which
 * the runtime imports as a type, so no bundle carries it.
 */
export const RUNTIME_ENUMS = ${ts(Object.fromEntries(RUNTIME_ENUM_KEYS.map((key) => [key, enums[key]])))} as const;

/** Every enum, as a type (its values are \`spec-enums.generated.ts\`'s, for the tests and tools). */
export type { ENUMS } from './spec-enums.generated';

/** Each glass material, as each platform draws it. */
export const GLASS = ${ts(glass)} as const;

/** The colour role a solid control of each Bloom tone fills with. */
export const TONE_ROLE = ${ts(withoutComment(spec.toneRole))} as const;

/** A box modifier's place in one view's stack of effects (see style.ts, layers). */
export const LAYER_RANK = ${ts(layerRank)} as const;

/** The nodes whose own \`aspectRatio\` sizes what they draw (an image, a call grid's tiles), never their box. */
export const OWN_ASPECT_RATIO: readonly string[] = ${ts(
  Object.keys(nodes).filter((kind) => nodes[kind].modifiers.includes('aspectRatio')),
)};

/** The traits a view hands everything inside it. */
export const ENVIRONMENT = ${ts(spec.environment.traits)} as const;
export const ENVIRONMENT_DEFAULTS = ${ts(spec.environment.defaults)} as const;
/** Each environment value: the modifier a node inside takes it as, and the node kinds that take it. */
export const ENVIRONMENT_TAKERS = ${ts(environmentTakers)} as const;

/** The modifiers that place, size or name a view: a tree that only they modify reads nothing where it starts. */
export const READS_NOTHING: readonly string[] = ${ts(spec.reads.nothing)};
/** The nodes that are a host view of their own: a root whose tree is these alone and reads nothing is that view. */
export const HOST_VIEWS: readonly string[] = ${ts(spec.reads.hostViews)};

/**
 * Each modifier a feature family of its own draws, and the family
 * (\`@oxy.so/bloom-language/<family>\`): the core renderer draws a node chaining
 * one only once its family is loaded (\`modifierFamilies\`).
 */
export const MODIFIER_FAMILY: Readonly<Record<string, string>> = ${ts(modifierFamily)};

/** The object parameters (\`frame\`, \`position\`'s edges, \`offset\`): their keys and the token set of each value. */
export const OBJECTS = ${ts(objects)} as const;

/** The modifiers each node kind takes: a type, read by the type checks only, so no bundle carries it. */
export type NodeModifiers = ${ts(nodeModifiers)};

/** The modifiers a \`Group\` takes, the one row the runtime reads (what draws around a screen: \`screen()\`). */
export const GROUP_MODIFIERS: readonly string[] = ${ts(nodeModifiers.group)};

/** The densities each node kind's \`.density()\` takes: its Bloom component's own names. */
export const NODE_DENSITIES = ${ts(nodeDensities)} as const;

`;

// ── The web stylesheet ───────────────────────────────────────────

/** FNV-1a, base 36: a short class name that is stable across builds. */
function hash(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(36);
}

/**
 * The logical edges, as CSS logical properties. react-native-web localises
 * them per render (inline) or per StyleSheet; a class cannot, so the browser
 * resolves them against the document's direction (Bloom sets it on the root).
 */
const LOGICAL = {
  paddingStart: 'padding-inline-start',
  paddingEnd: 'padding-inline-end',
  marginStart: 'margin-inline-start',
  marginEnd: 'margin-inline-end',
  borderStartWidth: 'border-inline-start-width',
  borderEndWidth: 'border-inline-end-width',
  borderStartColor: 'border-inline-start-color',
  borderEndColor: 'border-inline-end-color',
  start: 'inset-inline-start',
  end: 'inset-inline-end',
  borderTopStartRadius: 'border-start-start-radius',
  borderTopEndRadius: 'border-start-end-radius',
  borderBottomStartRadius: 'border-end-start-radius',
  borderBottomEndRadius: 'border-end-end-radius',
};
/** react-native-web's precedence group for logical longhands. */
const LOGICAL_ORDER = 2.2;

/** The web value of a role. */
const roleValue = (role) => webColor(colors[role][1]);

const rules = [];
const classes = {};
/** Each rule's place in the order it was written: the tie-break the stable sort keeps. */
const pushRule = (rule) => rules.push({ ...rule, seq: rules.length });

/**
 * One class for one property at one value. `key` is what the runtime looks the
 * class up by. A value react-native-web writes as more than one rule (a
 * `pointerEvents` of `none` also reaches the children, `>*`) keeps each rule,
 * under the language's class name.
 */
function addClass(property, value, key) {
  if (classes[key]) return;
  const name = `bl${hash(key)}`;
  if (LOGICAL[property]) {
    const css = typeof value === 'number' ? `${value}px` : value;
    pushRule({ order: LOGICAL_ORDER, name, key, text: `.${name}{${LOGICAL[property]}:${css};}` });
  } else {
    const [, ordered] = atomic(preprocess({ [property]: value }, {}));
    if (ordered.length !== 1)
      throw new Error(`${property}: expected one rule, got ${ordered.length}`);
    const [[ruleTexts, order]] = ordered;
    for (const text of ruleTexts) {
      const own = /^\.[\w-]+/.exec(text)[0];
      pushRule({
        order,
        name,
        key,
        text: `.${name}${text.slice(own.length).replace(/^(\S*) \{/, '$1{')}`,
      });
    }
  }
  classes[key] = name;
}

const numbers = (table) => [...new Set(Object.values(table).filter((v) => typeof v === 'number'))];
const spaceValues = numbers(scales.space);
const fontSizes = [
  ...new Set([...numbers(scales.fontSize), ...Object.values(typeRamp).map((s) => s[0])]),
];

const valueClass = (property, value) => addClass(property, value, `${property}:${value}`);
const roleClass = (property, role) => addClass(property, roleValue(role), `${property}:@${role}`);

// Box: padding, negative padding (margins), frame and stack spacing.
for (const edge of ['Top', 'Bottom', 'Start', 'End']) {
  for (const value of spaceValues) valueClass(`padding${edge}`, value);
  for (const value of spaceValues) if (value > 0) valueClass(`margin${edge}`, -value);
}
// Physical sides, and margins (style.ts, margin): every space rung, inward and outward.
for (const edge of ['Top', 'Bottom', 'Start', 'End', 'Left', 'Right']) {
  for (const value of spaceValues) {
    if (edge === 'Left' || edge === 'Right') valueClass(`padding${edge}`, value);
    valueClass(`margin${edge}`, value);
    if (value > 0) valueClass(`margin${edge}`, -value);
  }
  valueClass(`margin${edge}`, 'auto');
}
for (const property of [
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'gap',
  // `.horizontalSpacing()` and `.verticalSpacing()`: a stack's gap along one axis.
  'columnGap',
  'rowGap',
]) {
  for (const value of spaceValues) valueClass(property, value);
}
for (const property of objects.frame.keys)
  for (const value of Object.values(scales.length)) valueClass(property, value);
// `infinite` is Tailwind's rounded-full, on the web `calc(infinity * 1px)` (tokens.ts, INFINITE_RADIUS).
for (const value of [...numbers(scales.corner), 'calc(infinity * 1px)']) {
  valueClass('borderRadius', value);
  // A corner per side (style.ts, corner): logical, as the edges are, and physical.
  for (const corner of [
    'TopStart',
    'TopEnd',
    'BottomStart',
    'BottomEnd',
    'TopLeft',
    'TopRight',
    'BottomLeft',
    'BottomRight',
  ])
    valueClass(`border${corner}Radius`, value);
}
valueClass('overflow', 'hidden');
// `.childSpacing()`: Tailwind's space-x/space-y rule, word for word, on the children of
// the view that has the class (style.ts, layoutStyle). Its own key: no React Native style has it.
for (const value of spaceValues) {
  for (const [key, axis, side] of [
    ['childSpacingX', 'x', 'inline'],
    ['childSpacingY', 'y', 'block'],
  ]) {
    const id = `${key}:${value}`;
    if (classes[id]) continue;
    const name = `bl${hash(id)}`;
    const reverse = `var(--tw-space-${axis}-reverse)`;
    pushRule({
      order: LOGICAL_ORDER,
      name,
      key: id,
      text: `:where(.${name} > :not(:last-child)){--tw-space-${axis}-reverse:0;margin-${side}-start:calc(${value}px * ${reverse});margin-${side}-end:calc(${value}px * calc(1 - ${reverse}));}`,
    });
    classes[id] = name;
  }
}
for (const value of numbers(scales.opacity)) valueClass('opacity', value);
// Borders: react-native-web's hairline is 1px.
for (const value of enums.borderStyle) valueClass('borderStyle', value);
for (const edge of ['', 'Top', 'Bottom', 'Start', 'End', 'Left', 'Right']) {
  valueClass(`border${edge}Width`, 1);
  for (const role of classRoles) roleClass(`border${edge}Color`, role);
}
for (const role of classRoles) {
  roleClass('color', role);
  roleClass('backgroundColor', role);
  roleClass('outlineColor', role);
}
// Elevation and rings (style.ts, layers): Bloom's shadow roles, an outline at each border width.
for (const value of Object.values(scales.shadow)) valueClass('boxShadow', value);
for (const value of ['solid', 'none']) valueClass('outlineStyle', value);
for (const value of numbers(scales.borderWidth)) valueClass('outlineWidth', value);
for (const value of spaceValues) valueClass('outlineOffset', value);
// Stacks and placement.
valueClass('flexDirection', 'row');
valueClass('position', 'relative');
valueClass('position', 'absolute');
for (const side of ['top', 'right', 'bottom', 'left']) valueClass(side, 0);
// A pinned view's edges (style.ts, placement): every space rung, inward and outward.
for (const side of ['top', 'bottom', 'start', 'end', 'left', 'right']) {
  for (const value of spaceValues) {
    valueClass(side, value);
    if (value > 0) valueClass(side, -value);
  }
}
// `auto` is Tailwind's z-auto on the web (style.ts, placeStyle).
for (const value of [...numbers(scales.zIndex), 'auto']) valueClass('zIndex', value);
for (const value of ['none', 'flex']) valueClass('display', value);
valueClass('flexDirection', 'column');
for (const value of ['wrap', 'nowrap']) valueClass('flexWrap', value);
for (const value of [
  'flex-start',
  'center',
  'flex-end',
  'space-between',
  'space-around',
  'space-evenly',
])
  valueClass('justifyContent', value);
for (const value of Object.values(scales.alignment)) {
  valueClass('alignItems', value);
  valueClass('alignSelf', value);
}
valueClass('flex', 1);
for (const value of numbers(scales.shrink)) valueClass('flexShrink', value);
// Tailwind's flex utilities (style.ts, placement): each longhand they write.
for (const [grow, shrink, basis] of Object.values(withoutComment(scales.flex))) {
  if (grow !== null) valueClass('flexGrow', grow);
  if (shrink !== null) valueClass('flexShrink', shrink);
  if (basis !== null) valueClass('flexBasis', basis);
}
for (const value of [...spaceValues, ...Object.values(scales.length)])
  valueClass('flexBasis', value);
// Hit testing, and a view only assistive technology reads (style.ts, placement).
for (const value of ['none', 'auto', 'box-none', 'box-only']) valueClass('pointerEvents', value);
valueClass('borderWidth', 0);
valueClass('clipPath', 'inset(50%)');
// Type: sizes, ramp line heights, every size at every leading and every tracking, weights.
for (const value of fontSizes) valueClass('fontSize', value);
const lineHeights = new Set(Object.values(typeRamp).map((s) => s[1]));
for (const size of fontSizes)
  for (const ratio of Object.values(scales.leading)) lineHeights.add(size * ratio);
for (const value of Object.values(scales.leadingPx)) lineHeights.add(value);
for (const value of lineHeights) valueClass('lineHeight', value);
const letterSpacings = new Set(Object.values(typeRamp).map((s) => s[2]));
for (const size of fontSizes)
  for (const em of Object.values(scales.tracking)) letterSpacings.add(size * em);
for (const value of Object.values(scales.trackingPx)) letterSpacings.add(value);
for (const value of letterSpacings) valueClass('letterSpacing', value);
for (const value of new Set([
  ...Object.values(scales.weight),
  ...Object.values(typeRamp).map((s) => s[3]),
])) {
  valueClass('fontWeight', value);
}
valueClass('whiteSpace', 'nowrap');
valueClass('textOverflow', 'ellipsis');
// Text: slant, decoration and case (style.ts, textStyle). Alignment stays inline:
// react-native-web writes it per direction, which one class cannot.
valueClass('fontStyle', 'italic');
for (const value of ['underline', 'line-through', 'underline line-through'])
  valueClass('textDecorationLine', value);
for (const value of enums.textCase) valueClass('textTransform', value);
valueClass('fontVariant', ['tabular-nums']);
// A web list (render.tsx, stack): its markers, and each row as a list item.
for (const value of enums.listMarker) valueClass('listStyleType', value);
valueClass('display', 'list-item');
valueClass('wordBreak', 'break-all');
valueClass('overflowWrap', 'break-word');
// Geometry (style.ts, geometry): one custom property per transform component,
// composed by one transform of the components a view uses, so a variant class
// sets only its own component. A transform's anchor is its transform-origin.
const GEOMETRY_VAR = {
  translateX: '--bl-tx',
  translateY: '--bl-ty',
  rotate: '--bl-r',
  scale: '--bl-s',
};
const GEOMETRY_CSS = {
  translateX: (value) => `${value}px`,
  translateY: (value) => `${value}px`,
  rotate: (value) => `${value}deg`,
  scale: (value) => String(value),
};
const offsets = [...new Set([...spaceValues, ...spaceValues.map((value) => -value)])];
const geometryValues = {
  translateX: offsets,
  translateY: offsets,
  rotate: numbers(scales.rotation),
  scale: numbers(scales.scale),
};
for (const [component, values] of Object.entries(geometryValues))
  for (const value of values)
    addClass(GEOMETRY_VAR[component], GEOMETRY_CSS[component](value), `${component}:${value}`);
const components = Object.keys(GEOMETRY_VAR);
for (let mask = 1; mask < 1 << components.length; mask++) {
  const used = components.filter((_, i) => mask & (1 << i));
  const value = used.map((part) => `${part}(var(${GEOMETRY_VAR[part]}))`).join(' ');
  addClass('transform', value, `transform:${used.join('+')}`);
}
for (const value of Object.values(scales.anchor)) valueClass('transformOrigin', value);

// react-native-web's precedence (shorthands before longhands), then by name, so
// the sheet is the same text on every run.
rules.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const fullSheet = rules.map((rule) => rule.text).join('\n');

/**
 * The sheet as the runtime holds it (web-classes.ts): each rule is a template
 * of one property, its class name `¤` and its value `§`, and the values that
 * fill it (a role as `@role`, filled with the role's web colour). The class
 * name is `bl` + the FNV-1a of `property:value`, as above, so the class table
 * is the keys alone. The runtime expands it once, on the first view styled on
 * the web, and the expansion is checked here (and by the digest, in
 * web-classes.test.ts) to be the sheet and the table react-native-web's
 * compiler wrote, character for character.
 */
const roleCss = Object.fromEntries(classRoles.map((role) => [role, roleValue(role)]));
const NAME = '¤';
const VALUE = '§';
const SEPARATOR = '|';
const fill = (template, name, value) => template.replace(NAME, name).split(VALUE).join(value);
const substitute = (value) => (value.startsWith('@') ? roleCss[value.slice(1)] : value);
const groups = [];
for (const rule of rules.toSorted((a, b) => a.seq - b.seq)) {
  const property = rule.key.slice(0, rule.key.indexOf(':'));
  const value = rule.key.slice(property.length + 1);
  if (value.includes(SEPARATOR) || value.includes(NAME) || value.includes(VALUE))
    throw new Error(`web sheet: ${rule.key} holds a reserved character`);
  const css = substitute(value);
  if (css === undefined) throw new Error(`web sheet: ${rule.key} names no role with a colour`);
  let group = groups.find(
    (g) =>
      g.property === property &&
      g.order === rule.order &&
      fill(g.template, rule.name, css) === rule.text,
  );
  if (group === undefined) {
    const named = rule.text.replace(`.${rule.name}`, `.${NAME}`);
    group = { property, order: rule.order, template: named.split(css).join(VALUE), values: [] };
    if (fill(group.template, rule.name, css) !== rule.text) group.template = named; // A rule whose value is not in its text (a transform's components).
    groups.push(group);
  }
  group.values.push(value);
}

/** The runtime's expansion (web-classes.ts, `expand`), run here against the compiler's output. */
function expand() {
  const names = {};
  const out = [];
  for (const { property, order, template, values } of groups) {
    for (const value of values) {
      const key = `${property}:${value}`;
      names[key] ??= `bl${hash(key)}`;
      out.push({ order, name: names[key], text: fill(template, names[key], substitute(value)) });
    }
  }
  out.sort((a, b) => a.order - b.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { names, sheet: out.map((rule) => rule.text).join('\n') };
}
{
  const expanded = expand();
  if (expanded.sheet !== fullSheet)
    throw new Error('web sheet: the compact form expands to another sheet');
  const want = Object.entries(classes).sort();
  const got = Object.entries(expanded.names).sort();
  if (JSON.stringify(want) !== JSON.stringify(got))
    throw new Error('web sheet: the compact form names other classes');
}
const digest = (text) => createHash('sha256').update(text).digest('hex');
const classDigest = digest(
  Object.entries(classes)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, name]) => `${key}=${name}`)
    .join('\n'),
);

const webSheet = `// ${HEADER}
/* eslint-disable */

/**
 * Every class the language can put on a react-native-web host, compactly: each
 * entry is one property's rule template (\`${NAME}\` its class, \`${VALUE}\` its value), its
 * place in react-native-web's precedence order, and the values that fill it,
 * \`${SEPARATOR}\`-separated (a role as \`@role\`, filled from \`WEB_ROLES\`). Expanded once,
 * on the web only (web-classes.ts); native never loads it (web-classes.native.ts).
 */
export const WEB_RULES: readonly (readonly [property: string, order: number, template: string, values: string])[] = ${JSON.stringify(
  groups.map((g) => [g.property, g.order, g.template, g.values.join(SEPARATOR)]),
)};

/** Each colour role's web value, for the rules a role fills. */
export const WEB_ROLES: Readonly<Record<string, string>> = ${ts(roleCss)};

/** The custom property each transform component sets; \`transform:<components>\` composes them. */
export const GEOMETRY_VAR = ${ts(GEOMETRY_VAR)} as const;

/**
 * The SHA-256 of the sheet react-native-web's compiler wrote and of its class
 * table (\`key=class\` lines, by key): what the expansion must give back
 * (web-classes.test.ts). Read by that test only.
 */
export const WEB_SHEET_DIGEST = ${JSON.stringify(digest(fullSheet))};
export const WEB_CLASS_DIGEST = ${JSON.stringify(classDigest)};
`;

// ── The compiler's tables ────────────────────────────────────────

const tokenSets = tokenSetsOf(spec);

const rustStr = (s) => JSON.stringify(s);
const rustList = (items) => `&[${items.map(rustStr).join(', ')}]`;
const rustOption = (s) => (s ? `Some(${rustStr(s)})` : 'None');

const rust = `//! ${HEADER}
//!
//! The names the compiler checks a chain against. Values are the runtime's;
//! the compiler never resolves a token, it only proves one is valid.

/// A node kind: the constructors that make it, every modifier it takes, the
/// densities its \`density()\` takes, the token sets its \`size()\`,
/// \`tint()\`, \`style()\`, \`shape()\` and \`blend()\` read, and its own
/// parameters for the modifiers it takes narrower than the modifier's.
pub struct NodeSpec {
    pub kind: &'static str,
    pub constructors: &'static [&'static str],
    pub modifiers: &'static [&'static str],
    pub densities: &'static [&'static str],
    pub size: Option<&'static str>,
    pub tint: Option<&'static str>,
    pub style: Option<&'static str>,
    pub shape: Option<&'static str>,
    pub blend: Option<&'static str>,
    pub params: &'static [(&'static str, &'static [&'static str])],
}

/// Token set name → its token names.
pub const TOKEN_SETS: &[(&str, &[&str])] = &[
${Object.entries(tokenSets)
  .map(([name, tokens]) => `    (${rustStr(name)}, ${rustList(tokens)}),`)
  .join('\n')}
];

/// The modifiers a variant (\`when(condition, v => v…)\`) can change.
pub const VARIANT_MODIFIERS: &[&str] = ${rustList(spec.variants.modifiers)};

/// What a condition known as the view renders (a platform, \`disabled\`, a boolean) cannot make the
/// chain's own; any other modifier the node takes it can (\`variants.held\`).
pub const NOT_HELD_MODIFIERS: &[&str] = ${rustList(spec.variants.held.except)};

/// The loops (\`.repeatForever(loop)\`) whose frames change opacity: each one fades the view.
pub const FADING_LOOPS: &[&str] = ${rustList(
  Object.keys(loops).filter((name) => loops[name].frames.some((frame) => 'opacity' in frame)),
)};

/// The parameters that take points (a number the view computes as it renders) besides their tokens.
pub const POINT_PARAMS: &[&str] = ${rustList(pointParams)};

/// The parameters that take a whole number written out besides their tokens (\`supportingLines(2)\`).
pub const NUMBER_PARAMS: &[&str] = ${rustList(numberParams)};

/// The modifiers that place, size or name a view, reading nothing where a tree starts (\`reads.nothing\`).
pub const READS_NOTHING: &[&str] = ${rustList(spec.reads.nothing)};

/// The nodes that are a host view of their own (\`reads.hostViews\`): a root of these alone that reads nothing is that view.
pub const HOST_VIEWS: &[&str] = ${rustList(spec.reads.hostViews)};

/// Each modifier a feature family of its own draws (\`modifierFamilies\`), sorted, and
/// its family: bloomc imports \`@oxy.so/bloom-language/<family>\` into every module that
/// chains one, so the renderer never meets it unloaded.
pub const MODIFIER_FAMILIES: &[(&str, &str)] = &[
${Object.entries(modifierFamily)
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([kind, family]) => `    (${rustStr(kind)}, ${rustStr(family)}),`)
  .join('\n')}
];

/// The modifiers of \`READS_NOTHING\` that take a function or a ref, read by the React Compiler only as a JSX prop.
pub const HANDLERS: &[&str] = ${rustList(spec.reads.handlers)};

/// What a scroll view's content view (\`.contentView(v => v…)\`) sets: the layout of one view.
pub const CONTENT_VIEW_MODIFIERS: &[&str] = ${rustList(spec.contentView.modifiers)};

/// Modifier → its parameter types, in order (\`?\` optional).
pub const MODIFIERS: &[(&str, &[&str])] = &[
${Object.entries(modifiers)
  .map(([name, params]) => `    (${rustStr(name)}, ${rustList(params)}),`)
  .join('\n')}
];

pub const NODES: &[NodeSpec] = &[
${Object.entries(nodes)
  .map(
    ([kind, node]) =>
      `    NodeSpec { kind: ${rustStr(kind)}, constructors: ${rustList(node.constructors)}, modifiers: ${rustList(nodeModifiers[kind])}, densities: ${rustList(node.densities ?? [])}, size: ${rustOption(node.size)}, tint: ${rustOption(node.tint)}, style: ${rustOption(node.style)}, shape: ${rustOption(node.shape)}, blend: ${rustOption(node.blend)}, params: &[${Object.keys(
        node.params ?? {},
      )
        .map((name) => `(${rustStr(name)}, ${rustList(paramsOf(spec, node, name))})`)
        .join(', ')}] },`,
  )
  .join('\n')}
];

/// Each node constructor's positional parameters (\`...children\`, \`...text\`, \`view\`, \`label\`,
/// \`string\`, \`number\`, \`boolean\`, \`binding\`, \`icon\`, \`value\`; \`?\` when optional), read from
/// its declaration by \`generate-signatures.mjs\`.
pub const SIGNATURES: &[(&str, &[&str])] = &[
${Object.entries(withoutComment(spec.signatures ?? {}))
  .map(([name, params]) => `    (${rustStr(name)}, ${rustList(params)}),`)
  .join('\n')}
];

/// The modifiers whose value TS takes as \`undefined\` (a \`.bloom\` token argument may be
/// \`none\` there), read from \`Node\`'s methods by \`generate-signatures.mjs\`.
pub const NONE_MODIFIERS: &[&str] = ${rustList(spec.noneModifiers ?? [])};

/// Each modifier's object fields TS types as a React element (\`header\`'s \`right\`): a Bloom view
/// given there crosses as \`toElement(view)\` (\`elementFields\`, by \`generate-signatures.mjs\`).
pub const ELEMENT_FIELDS: &[(&str, &[&str])] = &[
${Object.entries(withoutComment(spec.elementFields ?? {}))
  .map(([name, fields]) => `    (${rustStr(name)}, ${rustList(fields)}),`)
  .join('\n')}
];

/// Each universal modifier's category (\`modifierCategories\`): what a backend that draws
/// modifiers itself (the native runtimes, ADR 0003) does with it. A modifier not listed is
/// \`node\`: an option its node's own implementation reads.
pub const MODIFIER_CATEGORIES: &[(&str, &str)] = &[
${Object.entries(spec.modifierCategories?.universal ?? {})
  .flatMap(([category, names]) =>
    names.map((name) => `    (${rustStr(name)}, ${rustStr(category)}),`),
  )
  .join('\n')}
];

/// A glass value's methods (\`regular.tint('primary', 'subtle')\`) → their parameter types.
pub const GLASS_VALUE: &[(&str, &[&str])] = &[
${Object.entries(glassValue)
  .map(([name, params]) => `    (${rustStr(name)}, ${rustList(params)}),`)
  .join('\n')}
];

/// An object parameter (\`frame({ … })\`, \`position({ … })\`…): its type, the keys it takes,
/// the token set every value is in, and whether one token on its own is the object too.
pub const OBJECTS: &[(&str, &[&str], &str, bool)] = &[
${Object.entries(objects)
  .map(
    ([name, { keys, tokens, orToken }]) =>
      `    (${rustStr(name)}, ${rustList(keys)}, ${rustStr(tokens)}, ${orToken === true}),`,
  )
  .join('\n')}
];

/// A typed object (\`dialogButton\`): each key's type (\`string\`, \`number\`, \`boolean\`, \`action\`,
/// \`value\` or a token set), with \`?\` when it may be left out. A parameter \`[name]\` is a list of it.
pub const OBJECT_FIELDS: &[(&str, &[(&str, &str)])] = &[
${Object.entries(objects)
  .filter(([, { fields }]) => fields)
  .map(
    ([name, { fields }]) =>
      `    (${rustStr(name)}, &[${Object.entries(fields)
        .map(([key, type]) => `(${rustStr(key)}, ${rustStr(type)})`)
        .join(', ')}]),`,
  )
  .join('\n')}
];
`;

// ── The SF Symbols table ─────────────────────────────────────────

// Both sides of every entry are checked: the icon is one of Bloom's (a glyph
// module in any of Bloom's icon folders: remix, simple-icons, social…), and
// the symbol is one SF Symbols names (sf-symbols-typescript, expo-router's own
// list of them).
const iconsRoot = join(packageRoot, '../../src/icons');
const iconFolders = readdirSync(iconsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '__tests__')
  .map((entry) => join(iconsRoot, entry.name));
const isBloomIcon = (icon) => iconFolders.some((folder) => existsSync(join(folder, `${icon}.tsx`)));
const symbolNames = new Set(
  readFileSync(require.resolve('sf-symbols-typescript/dist/index.d.ts'), 'utf8').match(
    /(?<=\| ')[^']+(?=')/g,
  ),
);
for (const [icon, symbol] of Object.entries(sfSymbols)) {
  if (!isBloomIcon(icon)) throw new Error(`sfSymbols: ${icon} is not a Bloom icon`);
  if (!symbolNames.has(symbol))
    throw new Error(`sfSymbols: ${icon} → ${symbol} is not an SF Symbol`);
}
const sfIcons = Object.keys(sfSymbols);
const sfTable = `// ${HEADER}
/* eslint-disable */
${sfIcons.map((icon) => `import { ${icon} } from '@oxy.so/bloom/icons/${icon}';`).join('\n')}

import type { IconComponent } from '../node';

/**
 * Each mapped Bloom icon's SF Symbol, by the icon component: what the tab
 * bar, the navigation bar and system menus draw for it on iOS. Import it only
 * from \`*.ios.tsx\` files.
 */
export const SF_SYMBOLS: ReadonlyMap<IconComponent, string> = new Map<IconComponent, string>([
${sfIcons.map((icon) => `  [${icon} as IconComponent, ${JSON.stringify(sfSymbols[icon])}],`).join('\n')}
]);
`;

const enumsTable = `// ${HEADER}
/* eslint-disable */

/**
 * Every enum of the spec, by name: the values each one takes. The runtime reads
 * these as types (\`import type { ENUMS }\`) and the few it reads as values from
 * \`RUNTIME_ENUMS\` (spec.generated.ts), so this table reaches no bundle; the
 * tests and the parity cases read it whole.
 */
export const ENUMS = ${ts(enums)} as const;
`;

// ── Write or check ───────────────────────────────────────────────

const outputs = [
  [join(packageRoot, 'src/generated/spec.generated.ts'), runtime],
  [join(packageRoot, 'src/generated/web-sheet.generated.ts'), webSheet],
  [join(packageRoot, 'src/generated/spec-enums.generated.ts'), enumsTable],
  [join(compilerRoot, 'crates/compiler/src/spec.generated.rs'), rust],
  [join(packageRoot, 'src/generated/sf-symbols.generated.ts'), sfTable],
];

let stale = 0;
for (const [path, text] of outputs) {
  if (check) {
    let current = '';
    try {
      current = readFileSync(path, 'utf8');
    } catch {}
    if (current !== text) {
      console.error(`stale: ${path} (run: bun run generate in packages/bloom-language)`);
      stale += 1;
    }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}
if (stale > 0) process.exit(1);
console.log(
  check
    ? 'language spec outputs are current'
    : `wrote ${outputs.length} outputs (${rules.length} web classes)`,
);
