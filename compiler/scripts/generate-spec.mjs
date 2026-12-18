#!/usr/bin/env node
/**
 * The compiler's tables (`spec.generated.rs`: every name it checks a chain against) from the
 * language's spec, `spec/language.json`.
 *
 *   node scripts/generate-spec.mjs --out-dir <dir>
 *
 * The crate's build script (`crates/compiler/build.rs`) runs it into Cargo's OUT_DIR at every build
 * whose spec changed; the table is never committed. Committed, it put every pull request that
 * touched the spec in conflict with every other one that did.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
import { outDirOf } from './out-dir.mjs';

const compilerRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(join(compilerRoot, 'spec/language.json'), 'utf8'));
const outDir = outDirOf('generate-spec.mjs', 'crates/compiler/build.rs');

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
  // A modifier's own set (`supportingLines`), or a scale a node's `.size` reads (`avatarSize`, the avatar's diameter).
  const taken =
    (param in spec.enums && Object.values(modifiers).some((params) => params.includes(param))) ||
    (param in spec.scales && Object.values(nodes).some((node) => node.size === param));
  if (!taken)
    throw new Error(`numbers: ${param} is no token set a modifier or a node's size takes`);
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
  'Generated by compiler/scripts/generate-spec.mjs from spec/language.json at build time.';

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
// A node's defaults (`avatar.defaults.size: "xl"`): what a modifier it takes is when the view sets none, a token of that modifier's set.
for (const [kind, node] of Object.entries(nodes)) {
  for (const [name, token] of Object.entries(withoutComment(node.defaults ?? {}))) {
    if (!node.modifiers.includes(name))
      throw new Error(`nodes.${kind}.defaults.${name}: the node does not list .${name}()`);
    const set = node[name];
    if (typeof set !== 'string' || !(tokenSetsOf(spec)[set] ?? []).includes(token))
      throw new Error(`nodes.${kind}.defaults.${name}: ${token} is no token of its set (${set})`);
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

/** Whether a node's token set holds every token of `set` (it is `set`, or a wider scale: a Button's `buttonSize` holds `controlSize`). */
const coversSet = (own, set) =>
  own === set ||
  (Array.isArray(spec.enums[own]) &&
    (spec.enums[set] ?? []).every((t) => spec.enums[own].includes(t)));
/** The node kinds that take each environment value: they list its modifier (from its token set, or a wider one). */
const environmentTakers = Object.fromEntries(
  Object.entries(withoutComment(spec.environment.values)).map(([name, value]) => [
    name,
    {
      own: value.own,
      kinds: Object.entries(nodes)
        .filter(
          ([, node]) =>
            node.modifiers.includes(value.own) &&
            (value.set === undefined || coversSet(node[value.own], value.set)),
        )
        .map(([kind]) => kind),
    },
  ]),
);

// ── The compiler's tables ────────────────────────────────────────

const tokenSets = tokenSetsOf(spec);

const rustStr = (s) => JSON.stringify(s);
const rustList = (items) => `&[${items.map(rustStr).join(', ')}]`;
/** A scale's steps, smallest first: its named rungs with a value in points (not a size named by its value, not `full`). */
const steps = (scale) =>
  Object.entries(scales[scale])
    .filter(
      ([name, value]) => typeof value === 'number' && String(value) !== name && name !== 'full',
    )
    .sort(([, a], [, b]) => a - b)
    .map(
      ([name, value]) =>
        `    (${rustStr(name)}, ${Number.isInteger(value) ? `${value}.0` : value}),`,
    )
    .join('\n');
for (const scale of ['space', 'corner'])
  for (const modifier of spec.steps[scale])
    if (!(modifier in modifiers)) throw new Error(`steps.${scale}: ${modifier} is no modifier`);
const rustOption = (s) => (s ? `Some(${rustStr(s)})` : 'None');

const rust = `// ${HEADER}
//
// The names the compiler checks a chain against. Values are the runtime's;
// the compiler never resolves a token, it only proves one is valid.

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

/// The parameters that take a whole number written out besides their tokens (\`supportingLines(2)\`, an avatar's \`.size(64)\`).
pub const NUMBER_PARAMS: &[&str] = ${rustList(numberParams)};

/// The space scale's steps and their points (\`scales.space\` less the sizes named by their value), smallest first.
pub const SPACE_STEPS: &[(&str, f64)] = &[
${steps('space')}
];

/// The corner scale's steps and their points (\`scales.corner\` less the runtime's radii named by their value and \`full\`), smallest first.
pub const CORNER_STEPS: &[(&str, f64)] = &[
${steps('corner')}
];

/// Each modifier that takes a step and nothing in between (\`steps\`), and the scale it takes one of.
pub const STEP_MODIFIERS: &[(&str, &str)] = &[
${['space', 'corner']
  .flatMap((scale) =>
    spec.steps[scale].map((modifier) => `    (${rustStr(modifier)}, ${rustStr(scale)}),`),
  )
  .join('\n')}
];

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

// ── Write ────────────────────────────────────────────────────────

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'spec.generated.rs'), rust);
