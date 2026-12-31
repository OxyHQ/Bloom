// The environment on the DOM (ADR 0004; spec §7.4): the values a view sets on everything inside it
// (`.environment(key, v)`, and the built-in `.disabled()`, `.controlSize()`, `.buttonStyle()`), and
// `@Environment(\.k)`, which reads them.
//
// A DOM view builds its children before its chain's modifiers run, so a value cannot be a modifier
// here: the compiler wraps the whole chain in `$provide(entries, () => chain)`, and everything built
// inside it (its children, a branch or a row drawn again later, a view it calls) is made under a
// computation whose context carries the values. A value that reads state is a getter, read where it
// is used, so a write reaches only what reads it.

import { bind, insert, type Region } from './core';
import type { BloomElement } from './nodes';
import type { ToolbarSlot } from './bottom-toolbar-mode';
import {
  $derive,
  $r,
  $signal,
  $v,
  type Context,
  context,
  type Getter,
  isGetter,
  root,
  type Value,
} from './reactive';
import { takers } from './tokens.generated';

/**
 * A value a view sets on everything inside it (the React runtime's `EnvironmentKey`): its name, the
 * value's identity, and what it is where nothing sets it. A key the React runtime made is the same
 * key here: both are read by `name`.
 */
export interface EnvironmentKey<T> {
  readonly name: string;
  readonly defaultValue: T;
  /**
   * What a view that sets the key gives what is inside it, from its own value and the one above it (the default where none is):
   * `.colorScope(nil)` keeps the scheme above. Without it, the view's own value.
   */
  inherit?(own: T, above: T): T;
}

/** The built-in values, set by `.disabled()`, `.controlSize()` and `.buttonStyle()`. */
export const environmentValues = Object.freeze({
  inputPlate: Object.freeze({ name: 'inputPlate', defaultValue: 'field' }) as EnvironmentKey<
    'field' | 'floating' | 'group'
  >,
  disabled: Object.freeze({ name: 'disabled', defaultValue: false }) as EnvironmentKey<boolean>,
  controlSize: Object.freeze({ name: 'controlSize', defaultValue: undefined }) as EnvironmentKey<
    string | undefined
  >,
  buttonStyle: Object.freeze({ name: 'buttonStyle', defaultValue: undefined }) as EnvironmentKey<
    string | undefined
  >,
  /** `\.isInButtonGroup`: the view is inside a `ButtonGroup` (one capsule, each button its segment); the compiler provides it around the group's content. */
  isInButtonGroup: Object.freeze({
    name: 'isInButtonGroup',
    defaultValue: false,
  }) as EnvironmentKey<boolean>,
  /** `\.screensaver`: inside the app's screensaver, which host draws it (`{ host: 'app' }`, `screensaver.ts`); none anywhere else. */
  screensaver: Object.freeze({
    name: 'screensaver',
    defaultValue: undefined,
  }) as EnvironmentKey<{ readonly host: 'app' | 'system' } | undefined>,
  /** What a pushed screen's Back does: the navigator gives it to every screen it draws over another, and the top toolbar drawn there takes it. */
  navigationBack: Object.freeze({
    name: 'navigationBack',
    defaultValue: undefined,
  }) as EnvironmentKey<(() => void) | undefined>,
  /**
   * Whether the screen a view is drawn in is the one in front (`.onScreenFocus`'s question): a stack's screens read it from their
   * environment (`navigator.ts`'s `keepAlive`), and a tab kept by `TabContent` reads its own. Outside any stack there is none, and a view is in front.
   */
  screenActive: Object.freeze({
    name: 'screenActive',
    defaultValue: undefined,
  }) as EnvironmentKey<boolean | undefined>,
  /**
   * Where a view's `.bottomToolbar(mode)` (or a screen's own bar) is declared (`bottom-toolbar-mode.ts`): the stack gives each screen its
   * own; a sheet or a dialog gives `null` (what is drawn there asks nothing of the app's toolbar); with none set, the app's.
   */
  bottomToolbarSlot: Object.freeze({
    name: 'bottomToolbarSlot',
    defaultValue: undefined,
  }) as EnvironmentKey<ToolbarSlot | null | undefined>,
  /**
   * `.rootToolbarLeading { view }`: what leads the top toolbar of every root screen inside (a shell's menu button, BloomUI's `AppShell(menuButton:)`), where a
   * pushed screen has its Back. Each toolbar builds its own (`top-toolbar.ts`); a sheet and a dialog draw none, and `none` on a screen takes it away there.
   */
  rootToolbarLeading: Object.freeze({
    name: 'rootToolbarLeading',
    defaultValue: undefined,
  }) as EnvironmentKey<(() => unknown) | null | undefined>,
  /**
   * `.rootToolbarTrailing { view }`: what ends the top toolbar of every screen inside, after the screen's own actions (a shell's notification bell),
   * root and pushed alike. Each toolbar builds its own (`top-toolbar.ts`); a sheet and a dialog draw none (they end with their close), and `none` on a
   * screen takes it away there.
   */
  rootToolbarTrailing: Object.freeze({
    name: 'rootToolbarTrailing',
    defaultValue: undefined,
  }) as EnvironmentKey<(() => unknown) | null | undefined>,
  /** What closes the sheet a view is in: the sheet gives it to its content, and a top toolbar drawn there ends with its close (`sheet.ts`). */
  sheetDismiss: Object.freeze({
    name: 'sheetDismiss',
    defaultValue: undefined,
  }) as EnvironmentKey<(() => void) | undefined>,
  /**
   * The scheme a `.colorScope(…)` draws what is inside it in (the compiler provides it around the chain); none keeps the one above,
   * and none anywhere is the system's. `@Environment(\.colorScheme)` reads it through `$colorScheme`.
   */
  colorScheme: Object.freeze({
    name: 'colorScheme',
    defaultValue: undefined,
    inherit: (own: ColorScheme | null | undefined, above: ColorScheme | null | undefined) =>
      own ?? above,
  }) as EnvironmentKey<ColorScheme | null | undefined>,
});

/** A scheme, as `.colorScope(…)` takes it and `@Environment(\.colorScheme)` gives it. */
export type ColorScheme = 'light' | 'dark';

let reduceMotion: Getter<boolean> | undefined;

/**
 * `@Environment(\.accessibilityReduceMotion)`: whether the page is asked for less motion (`prefers-reduced-motion: reduce`), a getter
 * that follows the system's setting as it changes. One media query for the page, watched once.
 */
export function $reduceMotion(): Getter<boolean> {
  if (reduceMotion) return reduceMotion;
  const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const [reduced, setReduced] = $signal(query?.matches ?? false);
  query?.addEventListener?.('change', (event) => setReduced(event.matches));
  reduceMotion = reduced;
  return reduced;
}

let systemScheme: Getter<ColorScheme> | undefined;

/** The system's scheme (`prefers-color-scheme`), a getter that follows it. One media query for the page, watched once. */
function $systemScheme(): Getter<ColorScheme> {
  if (systemScheme) return systemScheme;
  const query = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const [scheme, setScheme] = $signal<ColorScheme>(query?.matches ? 'dark' : 'light');
  query?.addEventListener?.('change', (event) => setScheme(event.matches ? 'dark' : 'light'));
  systemScheme = scheme;
  return scheme;
}

/**
 * `@Environment(\.colorScheme)`: the scheme the view is drawn in, the nearest `.colorScope(…)` that names one (the app's root
 * gives `Appearance`'s choice there), else the system's, a getter that follows both.
 */
export function $colorScheme(): Getter<ColorScheme> {
  const scoped = $env(environmentValues.colorScheme);
  const system = $systemScheme();
  return $r(() => scoped() ?? system());
}

/** An app's own environment value (`EnvironmentKey("session", default: v)`): define each once. */
export function defineEnvironment<T>(name: string, defaultValue: T): EnvironmentKey<T> {
  if (name in environmentValues)
    throw new Error(`[Bloom language] '${name}' is a built-in environment value: use .${name}().`);
  return Object.freeze({ name, defaultValue });
}

/** The environment where the current computation was made: the values set above it, by name. */
export type Environment = ReadonlyMap<string, Value<unknown>>;

/**
 * `build()` under `entries` set over the environment around it, in order (a later one wins, as a
 * later modifier of a chain does). What it builds keeps that environment for its life.
 *
 * A value the chain computes (`$r(() => …)`) is computed once for everything under it, and again only when what it reads changes:
 * every reader reads the same value, as SwiftUI's environment holds one. That matters for a value that holds views (a screen handing
 * the head of its list and its strip to the tab in front): read twice, a getter called each time would build them twice, and each tab
 * would draw new ones.
 */
export function $provide<T>(
  entries: readonly (readonly [EnvironmentKey<unknown>, Value<unknown>])[],
  build: () => T,
): T {
  const parent = context();
  const env = new Map(parent?.env);
  for (const [key, value] of entries) {
    const own = isGetter(value) ? $derive(value) : value;
    const inherit = key.inherit;
    if (!inherit) {
      env.set(key.name, own);
      continue;
    }
    // The value above, as it was where this view is built: the key's default where none is set.
    const above = env.has(key.name) ? env.get(key.name) : key.defaultValue;
    env.set(
      key.name,
      isGetter(own) || isGetter(above as Value<unknown>)
        ? $derive(() => inherit($v(own), $v(above as Value<unknown>)))
        : inherit(own, above),
    );
  }
  const given: Context = { ...parent, env };
  return under(
    root(() => build(), false, given),
    given,
  ) as T;
}

/**
 * What `$provide` built, with each region (a branch, a list) and each getter child drawn under its
 * environment too: a region builds its nodes where it is inserted (in the node that holds it, made
 * outside the values), and again later.
 */
function under(built: unknown, given: Context): unknown {
  if (Array.isArray(built)) return built.map((child) => under(child, given));
  const region = typeof built === 'object' && built !== null && '$region' in built;
  if (!region && !isGetter(built as Value<unknown>)) return built;
  const inner = built as Region;
  const drawn: Region = {
    $region: (parent, before) => root(() => insert(parent, inner, before), false, given),
    // A `for`'s rows, built under the environment too (a picker's options in a `for`, under the picker's `.disabled`).
    ...(region && inner.$rows
      ? {
          $rows: (within = (build) => build()) =>
            inner.$rows!((build) => root(() => within(build), false, given)),
        }
      : {}),
  };
  return drawn;
}

/** `@Environment(\.k)`: the value set above, read where it is used; else the key's default. */
export function $env<T>(key: EnvironmentKey<T>): Getter<T> {
  const env = context()?.env;
  if (env === undefined || !env.has(key.name)) return $r(() => key.defaultValue);
  const value = env.get(key.name) as Value<T>;
  return $r(() => $v(value));
}

// ---- the nodes that take a built-in value ----------------------------------------------------

/** What a value taken as an own modifier is where it reads `undefined`: the node's own default. */
const UNSET: Record<string, unknown> = { size: 'md', style: 'solid' };

/** Calls the node's own handler for `name`, if it has one. */
export function ownCall(e: BloomElement, name: string, args: unknown[]): boolean {
  const handler = e.$own?.[name] as ((...a: unknown[]) => void) | undefined;
  if (!handler) return false;
  handler(...args);
  return true;
}

// Keep geometry computed before layout on the same breakpoint as nodes.css.
export const adaptiveControlQuery = '(pointer: coarse), (max-width: 767px)';

/** Navigation's adaptiveControls is a scoped EnvironmentKey. Bind at the owning node so
 * a menu, sheet or dynamic branch keeps the setting where it was built, including a local opt-out. */
export function applyAdaptiveControls(e: HTMLElement): void {
  const mode = context()?.env?.get('adaptiveControls') as Value<boolean> | undefined;
  if (mode !== undefined)
    bind(mode, (enabled) => e.toggleAttribute('data-adaptive-controls', !!enabled));
}

const adaptiveKinds = new Set([
  'checkbox',
  'textEditor',
  'button',
  'buttonGroup',
  'textField',
  'search',
  'picker',
  'settingsSelect',
]);

/**
 * A node of `kind` takes the built-in values set above it (`disabled`, `controlSize` as its
 * `size`, `buttonStyle` as its `style`: the spec's `environment.values`, `takers`) as if its chain
 * named them first: the one its own chain names stops the one it took (`stopInherited`).
 */
export function taker(e: BloomElement, kind: string): BloomElement {
  e.$kind = kind;
  const env = context()?.env;
  if (env === undefined) return e;
  if (adaptiveKinds.has(kind)) applyAdaptiveControls(e);
  for (const [name, { own, kinds }] of Object.entries(takers)) {
    if (!kinds.includes(kind) || !env.has(name)) continue;
    const value = env.get(name);
    if (value === undefined) continue;
    const taken: Value<unknown> = isGetter(value) ? $r(() => $v(value) ?? UNSET[own]) : value;
    root((stop) => {
      if (e.$inherited === undefined) e.$inherited = {};
      e.$inherited[own] = stop;
      if (own === 'disabled') disable(e, taken as Value<boolean>);
      else ownCall(e, own, [taken]);
    });
  }
  return e;
}

/** Stops what `e` took from the environment as `name`: its own chain names its own. */
export function stopInherited(e: BloomElement, name: string): void {
  e.$inherited?.[name]?.();
}

/** The kinds whose disabled paint is their own rules (`:disabled`), not the one fade. */
const OWN_DISABLED_PAINT: ReadonlySet<string | undefined> = new Set([
  undefined,
  'stack',
  'zstack',
  // `button/shared.ts`: `disabledOpacity: 1`, the palette's disabled fill and ink.
  'button',
  // `switch/Switch.tsx`: the track's paint and the thumb faded, not the control.
  'toggle',
]);

/**
 * A node's `disabled`: its own handler, else the element's. A control without a disabled paint of
 * its own fades (`bl-disabled`, Bloom's `DISABLED_OPACITY`); a stack, and a node that takes no
 * `disabled` of its own (a text, a view), only stops taking presses, as on the React path, where
 * what it holds draws its own disabled paint.
 */
export function disable(e: BloomElement, v: Value<boolean>): void {
  if (ownCall(e, 'disabled', [v])) return;
  const dims = !OWN_DISABLED_PAINT.has(e.$kind);
  bind(v, (d) => {
    if ('disabled' in e) (e as HTMLButtonElement).disabled = !!d;
    e.setAttribute('aria-disabled', d ? 'true' : 'false');
    if (dims) e.classList.toggle('bl-disabled', !!d);
  });
}
