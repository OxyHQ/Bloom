import { createContext } from 'react';

import type { AnimationScope } from './motion/motion-node';
import type { Modifier } from './node';
import type { TextTraits } from './style';
import { isFontFamily } from './tokens';
import type { LiveCondition, Planned } from './variants';

/**
 * What an environment value may be: a token, a plain value, or an object (an
 * app's actions, a model), which the environment tells apart by identity.
 */
export type EnvironmentValue = string | number | boolean | object | null | undefined;

/** Whether `value` is an object or a function: a value told apart by identity, not by text. */
function held(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

const identities = new WeakMap<object, number>();
let nextIdentity = 0;

/**
 * An environment value's part of its modifier's key (`.environment(key, value)`):
 * a plain value's text (`=compact`), an object's identity (`#3`), so two
 * objects are two environments and the same object is one.
 */
export function environmentValueKey(value: EnvironmentValue): string {
  if (!held(value)) return `=${String(value)}`;
  let id = identities.get(value);
  if (id === undefined) {
    id = nextIdentity++;
    identities.set(value, id);
  }
  return `#${id}`;
}

/**
 * The environments derived under an object value, by that object: dropped with
 * it, so a provider whose value is a new object each render keeps none alive.
 */
const derivedByObject = new WeakMap<Env, WeakMap<object, Map<string, Env>>>();

/** Where `parent` interns what it derives: its own map, or the one of the first object value set. */
function internedIn(parent: Env, object: object | undefined): Map<string, Env> {
  if (object === undefined) return parent.derived;
  let byObject = derivedByObject.get(parent);
  if (byObject === undefined) {
    byObject = new WeakMap();
    derivedByObject.set(parent, byObject);
  }
  let derived = byObject.get(object);
  if (derived === undefined) {
    derived = new Map();
    byObject.set(object, derived);
  }
  return derived;
}

/**
 * The environment a view hands its descendants: the text and icon traits
 * (`foreground`, `font`, `weight`, `leading`, `tracking`) set above it, as SwiftUI's
 * environment carries `.font` and `.foregroundStyle` down.
 *
 * Inside one render pass it travels with the renderer's context; across a
 * `view()` boundary it travels through `EnvContext`, provided only where an
 * environment modifier changed it, so views under an unchanged environment
 * add no provider.
 *
 * Environments are interned: the same parent and the same modifiers always
 * give the same object, so a provider's value and the render memo compare
 * by identity, and the style caches key on `key`.
 */
export interface Env {
  readonly key: string;
  readonly text: TextTraits;
  /**
   * The environment values set above the view, by name: the built-in ones
   * (`disabled`, `controlSize`, `buttonStyle`) and an app's (`defineEnvironment`).
   */
  readonly values: ReadonlyMap<string, EnvironmentValue>;
  /** The modifiers each node kind takes from `values` (see `inheritedModifiers`), by kind. */
  readonly inherited: Map<string, readonly Modifier[]>;
  readonly derived: Map<string, Env>;
  /**
   * Where a `navigate()` press goes: the navigator of the router `layout()` or
   * `screen()` the view is drawn in (a deck panel's own, on the web). Absent
   * outside one.
   */
  readonly navigate: Navigate | undefined;
  /**
   * Inside an island (`.blur()`): a Button or FAB there paints with the
   * island's shared material (Bloom's `material="shared"`), as Bloom's own
   * controls in a `BlurIsland` do. A glass inside it ends it.
   */
  readonly island?: true;
  /**
   * The `.animation()` in scope where a boundary (`toElement`, a `view()`
   * body) is drawn, carried across it with the rest of the environment, so a
   * boundary reads one context. Inside a tree the renderer tracks the scope
   * itself (`Context.animation`); this is only what `EnvContext` carries.
   */
  readonly animation?: AnimationScope;
}

export type Navigate = (
  href: string,
  params: Readonly<Record<string, string | number>> | undefined,
  options?: { readonly replace?: boolean },
) => void;

export const ROOT_ENV: Env = {
  key: '',
  text: {
    foreground: undefined,
    font: undefined,
    family: undefined,
    weight: undefined,
    leading: undefined,
    tracking: undefined,
  },
  values: new Map(),
  inherited: new Map(),
  derived: new Map(),
  navigate: undefined,
};

/** The root environment of a navigator: the same traits as the root, presses that go through `navigate`. */
export function navigatorEnv(navigate: Navigate): Env {
  return { ...ROOT_ENV, inherited: new Map(), derived: new Map(), navigate };
}

export const EnvContext = createContext<Env>(ROOT_ENV);
EnvContext.displayName = 'BloomEnvironment';

const carriers = new WeakMap<Env, Map<AnimationScope | undefined, Env>>();

/**
 * `env` carrying `animation` across a boundary: what `EnvContext` provides
 * below a node whose environment or animation scope differs from the one
 * already provided. One object per environment and scope, so a provider's
 * value changes only when either does; it shares the environment's caches.
 */
export function carrying(env: Env, animation: AnimationScope | undefined): Env {
  if (env.animation === animation) return env;
  let byScope = carriers.get(env);
  if (byScope === undefined) {
    byScope = new Map();
    carriers.set(env, byScope);
  }
  let carrier = byScope.get(animation);
  if (carrier === undefined) {
    carrier = { ...env, animation };
    byScope.set(animation, carrier);
  }
  return carrier;
}

type EnvModifier = Extract<
  Modifier,
  { kind: 'foreground' | 'font' | 'weight' | 'leading' | 'tracking' | 'environment' | 'disabled' }
>;

function applyTrait(text: Partial<TextTraits>, modifier: EnvModifier): void {
  switch (modifier.kind) {
    case 'foreground':
      text.foreground = modifier.value;
      break;
    case 'font':
      // A family (`mono`, `display`) sets the face and keeps the size; a size keeps the face.
      if (isFontFamily(modifier.value)) text.family = modifier.value;
      else text.font = modifier.value;
      break;
    case 'weight':
      text.weight = modifier.value;
      break;
    case 'leading':
      text.leading = modifier.value;
      break;
    case 'tracking':
      text.tracking = modifier.value;
      break;
  }
}

/**
 * A modifier's part of an environment's key. A `disabled` modifier's own key is its kind alone
 * (`Node.set`), so its value is added: the environments under `.disabled(true)` and
 * `.disabled(false)` are interned apart, and a stack's children follow its state.
 */
function envKey(modifier: Modifier): string {
  return modifier.kind === 'disabled' ? `disabled:${String(modifier.value)}` : modifier.key;
}

/**
 * The environment under `modifiers`, and under `variants` (the traits a
 * `when()` changes: one that holds is a trait like any other; a live one is
 * kept beside the traits, for the text that draws them).
 */
export function deriveEnv(
  parent: Env,
  modifiers: readonly Modifier[],
  variants: readonly (readonly [Planned, Modifier])[] = [],
): Env {
  let key = '';
  // The style caches key on `Env.key`: an object value's identity stays out of it (what a
  // style reads is the text traits and the plain values), so a new object each render adds
  // no style. The first object set interns the environment by identity (`internedIn`).
  let styleKey = '';
  let object: object | undefined;
  const add = (prefix: string, modifier: Modifier) => {
    const part = `;${prefix}${envKey(modifier)}`;
    key += part;
    if (modifier.kind === 'environment' && held(modifier.value)) {
      object ??= modifier.value;
      styleKey += `;${prefix}env:${modifier.name}#`;
    } else styleKey += part;
  };
  for (const modifier of modifiers) add('', modifier);
  for (const [condition, modifier] of variants) add(`?${condition ?? ''}`, modifier);
  const derived = internedIn(parent, object);
  let env = derived.get(key);
  if (env) return env;
  const text: TextTraits = { ...parent.text };
  const own: Partial<TextTraits> = {};
  let values = parent.values;
  for (const modifier of modifiers as readonly EnvModifier[]) {
    if (modifier.kind === 'environment' || modifier.kind === 'disabled') {
      if (values === parent.values) values = new Map(values);
      (values as Map<string, EnvironmentValue>).set(
        modifier.kind === 'disabled' ? 'disabled' : modifier.name,
        modifier.value,
      );
    } else applyTrait(own, modifier);
  }
  Object.assign(text, own);
  // A trait set here is the view's own: what a variant above said of it no longer reaches in.
  const live: (readonly [LiveCondition, Partial<TextTraits>])[] = [];
  for (const [condition, changed] of parent.text.variants ?? []) {
    const kept = Object.fromEntries(Object.entries(changed).filter(([trait]) => !(trait in own)));
    if (Object.keys(kept).length > 0) live.push([condition, kept]);
  }
  for (const [condition, modifier] of variants) {
    if (condition === null) {
      applyTrait(text, modifier as EnvModifier);
      continue;
    }
    const changed: Partial<TextTraits> = {};
    applyTrait(changed, modifier as EnvModifier);
    live.push([condition, changed]);
  }
  text.variants = live.length > 0 ? live : undefined;
  env = {
    key: `${parent.key}${styleKey}`,
    text: Object.freeze(text) as TextTraits,
    values,
    inherited: values === parent.values ? parent.inherited : new Map(),
    derived: new Map(),
    navigate: parent.navigate,
    ...(parent.island ? { island: true } : null),
  };
  derived.set(key, env);
  return env;
}

/** The environment inside a material: an island's (`on`), or out of one (a glass). Interned as `deriveEnv`'s are. */
export function materialEnv(parent: Env, on: boolean): Env {
  if ((parent.island === true) === on) return parent;
  const key = on ? ';island' : ';glass';
  let env = parent.derived.get(key);
  if (env) return env;
  env = {
    key: `${parent.key}${key}`,
    text: parent.text,
    values: parent.values,
    inherited: parent.inherited,
    derived: new Map(),
    navigate: parent.navigate,
    ...(on ? { island: true } : null),
  };
  parent.derived.set(key, env);
  return env;
}
