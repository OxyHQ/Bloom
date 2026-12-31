// A view's own colour scheme and recipe (`.colorScope`, `.colorPreset`, `.seed`): the view and what is
// inside it drawn in them, the rest of the theme kept, as Kotlin's `ColorScope` draws them.
//
// The theme is CSS variables (`light-dark()` colours) and the paints baked from them (a surface's
// depths, the buttons, a dialog), so a scope is the variables and paints the view's palette gives,
// set for the view (`data-bloom-scope`), and everything inside reads them. The paints are baked here, where the
// page runs, by the same `domStyleParts` that bakes the page's stylesheet, from the palette's themes. A palette is
// had without solving it where it can be: the app's own preset (`App(colorPreset:)`) was solved when the app was
// built (`baked-palette.ts`), and the page's own colour is kept from its last visit (`PAGE_PALETTE_KEY`). Any other
// colour, a preset or a seed, is solved by the engine's `solve.ts`, loaded when a view first asks for one (once
// the first screen has settled, a page that names colours asks for it anyway). The first frame waits for it only
// when the page's saved colour is one it cannot draw yet (`themeReady`, which the entry awaits), and a view whose
// colour is still being solved is not shown until it is, so nothing is ever drawn in a colour it does not have. A
// theme on the app's root view is the page's too (its background and what shows past the view), as the root's is
// on Android.
import { onCleanup } from './reactive';
import type { BloomElement } from './nodes';
import { isCovered, onCoveredChange } from './marks';
import { markPageSettled, PAGE_THEME_KEY, PREPAINT_VARS } from './theme-prepaint';
import { setPageChrome } from './browser-chrome';
import * as engine from './paint-engine';
import { BAKED_PALETTE } from './baked-palette';
import {
  isColorPalette,
  isScheme,
  PALETTE_ENGINE,
  packScheme,
  schemeTheme,
  schemeVars,
} from './paint-engine/palette';
import {
  APP_COLOR_NAMES,
  HANDLE_COLOR_NAMES,
  PREMIUM_COLOR_NAMES,
} from './color-preset-names.generated';
import { domStyleParts, modeRules, scopedModes } from './paint';
import { afterFirstScreen } from './route-views';
import { DOM_PAINT_SPEC } from './structure.generated';

type Mode = 'light' | 'dark';
type Theme = engine.Theme;

interface Palette {
  /** Resolves the palette's theme, light or dark. */
  readonly theme: (mode: Mode) => Theme;
  /** The scope's variables, per mode. */
  readonly vars: (mode: Mode) => Record<string, string>;
}

/**
 * A view's colour: the recipe the engine solves, as Bloom's `BloomColorScope` and `BloomThemeProvider` take it (`colorPreset`, `seed`, `secondaryColor`,
 * `tertiaryColor`; the engine's scheme variant and contrast level). A seed rides over a preset; the rest tune whichever is there.
 */
export interface Recipe {
  preset?: string;
  seed?: string;
  /** Pins the secondary accent family to a colour (`#rrggbb`) instead of the derived rotation. */
  secondary?: string;
  /** Pins the tertiary accent family likewise. */
  tertiary?: string;
  /** The engine's scheme variant: how the seed's tones become roles. A preset's own when none. */
  variant?: string;
  /** −1 (low) … 0 (normal) … 1 (high). */
  contrast?: number;
}

export const VARIANTS: readonly string[] = [
  'vivid',
  'vibrant',
  'expressive',
  'tonalSpot',
  'neutral',
  'monochrome',
];
const HEX = /^#[0-9a-f]{6}$/i;

/** What a recipe may say, checked where it is given: a colour is `#rrggbb`, a variant one of the engine's, a contrast a number from -1 to 1. */
export function checkRecipePart(part: keyof Recipe, value: string | number | undefined): void {
  if (value === undefined) return;
  if (part === 'seed' || part === 'secondary' || part === 'tertiary') {
    if (typeof value !== 'string' || !HEX.test(value)) {
      throw new TypeError(
        `A ${part === 'seed' ? 'seed' : `${part} seed`} is a colour as "#rrggbb": ${JSON.stringify(value)}`,
      );
    }
  } else if (part === 'variant') {
    if (typeof value !== 'string' || !VARIANTS.includes(value)) {
      throw new TypeError(
        `A colour variant is one of ${VARIANTS.join(', ')}: ${JSON.stringify(value)}`,
      );
    }
  } else if (part === 'contrast') {
    if (typeof value !== 'number' || !(value >= -1 && value <= 1)) {
      throw new TypeError(`A contrast is a number from -1 to 1: ${JSON.stringify(value)}`);
    }
  }
}

/** Whether a recipe names a colour of its own (a preset or a seed), or only tunes the one around it. */
const hasBase = (r: Recipe | undefined) => r?.preset !== undefined || r?.seed !== undefined;
/** The parts a recipe may say, and nothing else a claim carries (its targets, whether it was released). */
const PARTS: readonly (keyof Recipe)[] = [
  'preset',
  'seed',
  'secondary',
  'tertiary',
  'variant',
  'contrast',
];
/**
 * Whether a recipe says nothing: none of its parts is given. Only the parts count, so a screen's claim with no colour (`.colorPreset(none)`, a profile
 * with no colour) is empty while it holds its targets, and claims nothing: the colour around the screen cascades into it.
 */
const isEmpty = (r: Recipe | undefined) => !r || PARTS.every((part) => r[part] === undefined);

const keyOf = (r: Recipe) =>
  JSON.stringify([
    r.preset ?? null,
    r.seed ?? null,
    r.secondary ?? null,
    r.tertiary ?? null,
    r.variant ?? null,
    r.contrast ?? null,
  ]);

/**
 * A palette as it travels (`paint-engine/palette.ts`: each scheme's variables and the two colours no variable holds), each scheme read once.
 * `seedOrder`: its theme is a seed's (`buildThemeFromSeed` writes its fields in another order than `buildTheme`).
 */
function travelled(light: readonly string[], dark: readonly string[], seedOrder: boolean): Palette {
  const themes = new Map<Mode, Theme>();
  const vars = new Map<Mode, Record<string, string>>();
  const scheme = (mode: Mode) => (mode === 'light' ? light : dark);
  return {
    theme: (mode) =>
      themes.get(mode) ??
      themes.set(mode, schemeTheme(scheme(mode), mode, seedOrder) as Theme).get(mode)!,
    vars: (mode) => vars.get(mode) ?? vars.set(mode, schemeVars(scheme(mode))).get(mode)!,
  };
}

/** A palette as it travels, from its themes and variables; none when they are not what a palette carries. */
function packed(
  palette: Palette,
): { seedOrder: boolean; light: string[]; dark: string[] } | undefined {
  const light = packScheme(palette.vars('light'), palette.theme('light'));
  const dark = packScheme(palette.vars('dark'), palette.theme('dark'));
  // A seed's theme writes its chart colours before its colours.
  const seedOrder = Object.keys(palette.theme('light'))[1] === 'chartColors';
  return light && dark ? { seedOrder, light, dark } : undefined;
}

/**
 * Where the page keeps the palette of its own colour, so its next load draws it without the engine's solving:
 * `{ key, engine, seedOrder, light, dark }`, the palette as it travels.
 */
export const PAGE_PALETTE_KEY = 'bloom.page-palette';

/** The palettes had without solving them, by recipe: the app's own preset, built with the app, and the page's own colour, kept from its last visit. */
const known = new Map<string, Palette>();
const BAKED_KEY = BAKED_PALETTE && keyOf({ preset: BAKED_PALETTE.recipe.preset });
if (BAKED_PALETTE && BAKED_KEY)
  known.set(BAKED_KEY, travelled(BAKED_PALETTE.light, BAKED_PALETTE.dark, false));
try {
  const saved = globalThis.localStorage?.getItem(PAGE_PALETTE_KEY);
  const kept = saved
    ? (JSON.parse(saved) as {
        key?: unknown;
        engine?: unknown;
        seedOrder?: unknown;
        light?: unknown;
        dark?: unknown;
      })
    : undefined;
  // One of another engine (an older page's) is solved again.
  if (
    kept &&
    typeof kept.key === 'string' &&
    kept.engine === PALETTE_ENGINE &&
    isScheme(kept.light) &&
    isScheme(kept.dark) &&
    !known.has(kept.key)
  )
    known.set(kept.key, travelled(kept.light, kept.dark, kept.seedOrder === true));
} catch {
  // No storage, or nothing readable in it: the page's colour is solved as any other.
}

type Solver = typeof import('./paint-engine/solve');
/** The engine's solving: loaded when asked for, or handed in by a host that has it at hand (a test, a server). */
let solver = (globalThis as { __bloomPaintSolver?: Solver }).__bloomPaintSolver;
let solverLoading: Promise<void> | undefined;
/** What waits for the solver: run once it is here. */
const awaitingSolver = new Set<() => void>();

/** The solver, asked for once; what waits for it runs when it comes. */
function loadSolver(): Promise<void> {
  if (solver) return Promise.resolve();
  solverLoading ??= import('./paint-engine/solve').then(
    (loaded) => {
      solver = loaded;
      const waiting = [...awaitingSolver];
      awaitingSolver.clear();
      for (const run of waiting) run();
    },
    () => {
      // Offline or a failed chunk: asked for again by the next view that needs it.
      solverLoading = undefined;
    },
  );
  return solverLoading;
}

/** Whether a recipe's palette is at hand: known, or solvable now. */
const drawable = (r: Recipe) => isEmpty(r) || !!solver || known.has(keyOf(r));

/**
 * A recipe whose palette needs the solver while it has not come: `then` runs once it is here, or once the palette is given (a view's own
 * `.colorPalette`, set after its colour). The solver is asked for after what is being built now, which may give it.
 */
function awaitsSolver(r: Recipe | undefined, then: () => void): boolean {
  if (!r || drawable(r)) return false;
  awaitingSolver.add(then);
  queueMicrotask(() => {
    if (awaitingSolver.size > 0) void loadSolver();
  });
  return true;
}

/** What waits for a palette runs again: one has just been given. */
function flushAwaiting(): void {
  const waiting = [...awaitingSolver];
  awaitingSolver.clear();
  for (const run of waiting) run();
}

/**
 * A palette solved where its colour was saved (`@oxy.so/bloom-language/paint-engine`'s `colorPalette`, a profile's or a theme's, sent with
 * the person's data): its colour is drawn from it with no solving here, a view that waits for it at once. A value that is no palette of this
 * engine (none, another engine's) gives nothing: the colour is solved here.
 */
export function givePalette(value: unknown): void {
  // Several at once (an account's colour and its theme's).
  if (Array.isArray(value)) {
    for (const each of value) givePalette(each);
    return;
  }
  if (!isColorPalette(value)) return;
  const key = keyOf(value.recipe);
  if (known.has(key)) return;
  known.set(key, travelled(value.light, value.dark, value.recipe.seed !== undefined));
  flushAwaiting();
}

/** The colour the page saved last time (`PAGE_THEME_KEY`'s recipe). */
function savedPageRecipe(): Recipe | undefined {
  try {
    const saved = globalThis.localStorage?.getItem(PAGE_THEME_KEY);
    return saved ? (JSON.parse(saved) as PageTheme).recipe : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves when the page's first frame can be drawn in the colour the page saved: at once when that colour's palette is at hand (the app's own
 * preset, the page's kept palette, no colour), else once the solver has come. The entry draws the app after it, as after its stylesheet.
 */
export function themeReady(): Promise<void> {
  const recipe = savedPageRecipe();
  return !recipe || drawable(recipe) ? Promise.resolve() : loadSolver().catch(() => {});
}

let prefetching = false;
/**
 * A page that names colours may name another later (a profile's colour): the solver is asked for once the first screen has settled, or at the
 * reader's first press or key, whichever comes first. A press is what opens a screen of another colour (a person from a post), and the first
 * screen of a page whose feed plays a video may not settle for seconds: the profile opened then would wait for the solver.
 */
function prefetchSolver(): void {
  if (prefetching || solver) return;
  prefetching = true;
  afterFirstScreen(() => void loadSolver());
  const doc = globalThis.document;
  if (!doc) return;
  const press = () => {
    doc.removeEventListener('pointerdown', press, true);
    doc.removeEventListener('keydown', press, true);
    void loadSolver();
  };
  doc.addEventListener('pointerdown', press, true);
  doc.addEventListener('keydown', press, true);
}

/**
 * The palette of a recipe: a known one, else the solver's. A preset with nothing to tune is the engine's preset (its hand-authored tokens included).
 * One that is tuned (a variant or a contrast level) is its seed's recipe, solved as a seed, so a preset whose tokens are authored (`oxy`) loses them to
 * the engine's roles; its accents pin the engine's pair (`secondaryHex`, `tertiaryHex`) when none is given. Without the solver, none
 * ({@link awaitsSolver}).
 */
function paletteOf(r: Recipe): Palette | undefined {
  const key = keyOf(r);
  const held = known.get(key);
  if (held) return held;
  const solved = solve(r);
  if (!solved) return undefined;
  // Each mode solved once: the scope, the page's chrome and what the page keeps read it again.
  const themes = new Map<Mode, Theme>();
  const vars = new Map<Mode, Record<string, string>>();
  const palette: Palette = {
    theme: (mode) => themes.get(mode) ?? themes.set(mode, solved.theme(mode)).get(mode)!,
    vars: (mode) => vars.get(mode) ?? vars.set(mode, solved.vars(mode)).get(mode)!,
  };
  known.set(key, palette);
  return palette;
}

function solve(r: Recipe): Palette | undefined {
  if (!solver) return undefined;
  const { buildTheme, buildScopeVars, buildThemeFromSeed, buildSeedScopeVars, APP_COLOR_PRESETS } =
    solver;
  let { seed, variant, secondary, tertiary } = r;
  const { contrast } = r;
  if (
    seed === undefined &&
    r.preset !== undefined &&
    (variant !== undefined || contrast !== undefined)
  ) {
    const recipe = (
      APP_COLOR_PRESETS as Record<
        string,
        { hex: string; variant: string; secondaryHex?: string; tertiaryHex?: string }
      >
    )[r.preset];
    if (!recipe) throw new TypeError(`Not a colour preset of Bloom's: ${JSON.stringify(r.preset)}`);
    seed = recipe.hex;
    variant ??= recipe.variant;
    secondary ??= recipe.secondaryHex;
    tertiary ??= recipe.tertiaryHex;
  }
  if (seed !== undefined) {
    const accents = { secondarySeed: secondary, tertiarySeed: tertiary };
    const options = { seed, variant: variant as never, contrastLevel: contrast, ...accents };
    return {
      theme: (mode) => buildThemeFromSeed(seed!, mode, variant as never, contrast, accents),
      vars: (mode) => buildSeedScopeVars({ ...options, mode }),
    };
  }
  if (r.preset !== undefined) {
    const name = r.preset as never;
    const accents =
      secondary !== undefined || tertiary !== undefined
        ? { secondaryHex: secondary, tertiaryHex: tertiary }
        : undefined;
    return {
      theme: (mode) => buildTheme(name, mode, false, accents),
      vars: (mode) => buildScopeVars(name, mode, accents),
    };
  }
  return undefined;
}

/**
 * A scope's paints that reach into what it holds (`:where([scope] .bl-surface)`, `[scope] .bl-button…`) are rules of equal specificity in every scope, so with a scope inside
 * another the one injected last would win, not the nearest. `@scope` ranks the rule of the nearest scoping root first when specificity ties (the selector is the same:
 * `:scope` counts as the attribute did), so each such rule is written inside one. A browser without `@scope` keeps the rules as they were.
 */
export function nearestScopeWins(css: string, root: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) {
      out.push(css.slice(i));
      break;
    }
    let depth = 1;
    let end = open + 1;
    while (end < css.length && depth > 0) {
      const c = css[end++];
      if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    const raw = css.slice(i, open);
    const block = css.slice(open + 1, end - 1);
    // What the rule is called, with the `/*needs:…*/` and `/*end*/` notes around it left where they are.
    const notes = /^(\s*\/\*[\s\S]*?\*\/)*/.exec(raw)?.[0] ?? '';
    const prelude = raw.slice(notes.length);
    const name = prelude.trim();
    if (name.startsWith('@media') || name.startsWith('@supports')) {
      out.push(`${raw}{${nearestScopeWins(block, root)}}`);
    } else if (name.startsWith('@') || !name.includes(`${root} `)) {
      out.push(`${raw}{${block}}`);
    } else {
      out.push(`${notes}@scope (${root}){${name.split(root).join(':scope')}{${block}}}`);
    }
    i = end;
  }
  return out.join('');
}

const supportsScope = () =>
  typeof (globalThis as { CSSScopeRule?: unknown }).CSSScopeRule !== 'undefined';

const injected = new Map<string, string>();
/** Each scope's recipe, by name: what a scope that only tunes a colour (`.contrast`, `.variant`) takes over. */
const recipeOf = new Map<string, Recipe>();
let next = 0;

// An unopened popover can own dozens of palette previews. A scope name is
// cheap, a style sheet for all six surface levels of every control is not.
// Track the live roots, including copies made by portals. A move in one batch
// keeps the same sheet and never changes the order between nested scopes.
type ScopePaint = { palette: Palette; style?: HTMLStyleElement; users: number };
const paints = new Map<string, ScopePaint>();
const attached = new WeakMap<Element, string>();
let styleObserver: MutationObserver | undefined;
const scopeSelector = '[data-bloom-scope]';

function updateStyles(records: MutationRecord[]) {
  const changed = new Set<Element>();
  function collect(node: Node) {
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (attached.has(element) || element.hasAttribute('data-bloom-scope')) changed.add(element);
    if (element.childElementCount) {
      for (const child of element.querySelectorAll(scopeSelector)) changed.add(child);
    }
  }
  for (const record of records) {
    if (record.type === 'attributes') changed.add(record.target as Element);
    else {
      record.removedNodes.forEach(collect);
      record.addedNodes.forEach(collect);
    }
  }
  const unused = new Set<ScopePaint>();
  for (const element of changed) {
    const before = attached.get(element);
    const name = element.isConnected ? element.getAttribute('data-bloom-scope') : null;
    if (before === name) continue;
    if (before) {
      const old = paints.get(before);
      if (old && --old.users === 0) unused.add(old);
      attached.delete(element);
    }
    if (!name) continue;
    const paint = paints.get(name);
    if (!paint) continue;
    attached.set(element, name);
    ++paint.users;
    if (!paint.style) paint.style = paletteStyle(name, paint.palette);
  }
  for (const paint of unused) {
    if (paint.users) continue;
    paint.style?.remove();
    paint.style = undefined;
  }
}

function scopeOf(recipe: Recipe, palette: Palette): string {
  const key = keyOf(recipe);
  const held = injected.get(key);
  if (held) return held;
  const name = `scope-${++next}`;
  injected.set(key, name);
  recipeOf.set(name, recipe);
  const paint: ScopePaint = { palette, users: 0 };
  paints.set(name, paint);
  // Without @scope the original insertion order breaks specificity ties.
  if (!supportsScope() || typeof MutationObserver === 'undefined') {
    paint.style = paletteStyle(name, palette);
  } else if (!styleObserver) {
    styleObserver = new MutationObserver(updateStyles);
    styleObserver.observe(globalThis.document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-bloom-scope'],
    });
  }
  return name;
}

function paletteStyle(name: string, palette: Palette): HTMLStyleElement {
  const root = `[data-bloom-scope="${name}"]`;
  const doc = globalThis.document;
  const variables = (mode: Mode) =>
    Object.fromEntries(
      Object.entries(palette.vars(mode)).filter(
        ([k]) => k.startsWith('--') && !k.startsWith('--color-'),
      ),
    );
  const css = [
    scopedModes(
      modeRules((r) => r, variables),
      root,
    ),
    ...domStyleParts(
      {
        spec: DOM_PAINT_SPEC as never,
        theme: palette.theme,
        active: { mode: 'system', root, scope: true, complete: true },
      },
      engine as never,
    ),
  ]
    .map((part) => (supportsScope() ? nearestScopeWins(part, root) : part))
    .join('\n');
  const style = doc.createElement('style');
  style.setAttribute('data-bloom-scope-style', name);
  style.textContent = css;
  doc.head.appendChild(style);
  return style;
}

/**
 * A single-child wrapper preserves the app's root view. A decoration also holds a layer,
 * but only its wrapped control can set the page theme, regardless of the drawing order.
 */
function page(view: HTMLElement): HTMLElement | null {
  let top: HTMLElement = view;
  while (top.parentElement && top.parentElement.id !== 'root') {
    const parent: BloomElement = top.parentElement;
    if (parent.children.length !== 1 && parent.$control !== top) return null;
    top = parent;
  }
  const host = top.parentElement;
  return host?.id === 'root' && host.parentElement === globalThis.document?.body
    ? globalThis.document.documentElement
    : null;
}

/** Applies `change` to the view, and, once it is the app's root view, to the page. */
export function scopeTo(view: HTMLElement, change: (target: HTMLElement) => void): void {
  change(view);
  queueMicrotask(() => {
    const root = page(view);
    if (root) change(root);
  });
}

/**
 * What the page remembers of its own colour (the app root view's `.colorPreset` / `.seed` / `.colorScope`, never a screen's claim), so the next load paints it
 * before any script runs: the entry `<head>` (`bloom build web`'s `index.html`) reads {@link PAGE_THEME_KEY} and writes `#bloom-prepaint`, the page's
 * background and text in both schemes, as Bloom's `getThemeBootstrap` does for the React host. The app's first frame takes over, and the style goes.
 */
interface PageTheme {
  recipe?: Recipe;
  scheme?: Mode;
  /** The page's background and text, light then dark. */
  bg?: [string, string];
  fg?: [string, string];
  /** The other roles the page paints before any script runs ({@link PREPAINT_VARS}), light then dark. */
  vars?: Record<string, [string, string]>;
}

function pageTheme(html: HTMLElement): PageTheme {
  const own = effective(html, ownColour.get(html));
  const scheme = html.getAttribute('data-bloom-scheme');
  const saved: PageTheme = scheme === 'light' || scheme === 'dark' ? { scheme } : {};
  const palette = own && paletteOf(own);
  if (own && palette) {
    saved.recipe = own;
    const light = palette.theme('light').colors;
    const dark = palette.theme('dark').colors;
    saved.bg = [light.background, dark.background];
    saved.fg = [light.text, dark.text];
    const [lightVars, darkVars] = [palette.vars('light'), palette.vars('dark')] as Record<
      string,
      unknown
    >[];
    const vars: Record<string, [string, string]> = {};
    for (const name of PREPAINT_VARS) {
      const [l, d] = [lightVars?.[name], darkVars?.[name]];
      if (typeof l === 'string' && typeof d === 'string') vars[name] = [l, d];
    }
    saved.vars = vars;
  }
  return saved;
}

/** The page's background in each scheme, by recipe: what the browser's chrome is drawn in (`browser-chrome.ts`). */
const backgrounds = new Map<string, readonly [string, string]>();

/**
 * The browser's chrome follows the colour the page is drawn in now: a screen's claim on it (a profile's colour), else the app's own, else the static head's,
 * and the scheme the app chose for the page.
 */
function syncChrome(): void {
  const html = globalThis.document?.documentElement;
  if (!html) return;
  const stack = claimsOn.get(html);
  const recipe = effective(html, stack?.length ? stack[stack.length - 1] : ownColour.get(html));
  if (awaitsSolver(recipe, syncChrome)) return;
  let pair: readonly [string, string] | undefined;
  if (recipe) {
    const key = keyOf(recipe);
    pair = backgrounds.get(key);
    const palette = pair ? undefined : paletteOf(recipe);
    if (palette) {
      pair = [palette.theme('light').colors.background, palette.theme('dark').colors.background];
      backgrounds.set(key, pair);
    }
  }
  const scheme = html.getAttribute('data-bloom-scheme');
  setPageChrome(pair, scheme === 'light' || scheme === 'dark' ? scheme : undefined);
}

function recordPage(): void {
  const html = globalThis.document?.documentElement;
  if (!html) return;
  markPageSettled();
  const own = effective(html, ownColour.get(html));
  // What the page saved stays until its own colour can be solved.
  if (awaitsSolver(own, recordPage)) return;
  const saved = pageTheme(html);
  syncChrome();
  try {
    if (saved.bg || saved.scheme)
      globalThis.localStorage?.setItem(PAGE_THEME_KEY, JSON.stringify(saved));
    else globalThis.localStorage?.removeItem(PAGE_THEME_KEY);
    // The page's own colour, kept for its next load when it is not the app's own preset, which comes with the app.
    const palette = own && !isEmpty(own) && paletteOf(own);
    const key = own && keyOf(own);
    const travelling = palette && key && key !== BAKED_KEY ? packed(palette) : undefined;
    if (travelling)
      globalThis.localStorage?.setItem(
        PAGE_PALETTE_KEY,
        JSON.stringify({ key, engine: PALETTE_ENGINE, ...travelling }),
      );
    else globalThis.localStorage?.removeItem(PAGE_PALETTE_KEY);
  } catch {
    // No storage (a private window, blocked site data): the page paints its colour once the app runs, as before.
  }
}

const isPage = (target: HTMLElement) => target === globalThis.document?.documentElement;

// A screen can choose dark or light without changing the panel's palette. When its
// stack moves or is covered, the panel gets its own scheme (or inheritance) back.
const ownScheme = new WeakMap<HTMLElement, string>();
const schemeClaims = new WeakMap<HTMLElement, HTMLElement[]>();

function applyScheme(target: HTMLElement): void {
  const stack = schemeClaims.get(target);
  const mode = ownScheme.get(stack?.length ? stack[stack.length - 1]! : target);
  target.style.colorScheme = mode ?? '';
  if (mode === undefined) target.removeAttribute('data-bloom-scheme');
  else target.setAttribute('data-bloom-scheme', mode);
}

export function setScheme(target: HTMLElement, mode: string | undefined): void {
  if (mode === undefined) ownScheme.delete(target);
  else ownScheme.set(target, mode);
  applyScheme(target);
  const claim = claimOf.get(target);
  if (claim) {
    const owner = claim.schemeTarget;
    if (owner && mode !== undefined) applyScheme(owner);
    else syncScheme(target, claim);
  }
  if (isPage(target)) recordPage();
}

/**
 * A view's colour is one scope from its preset and its seed together (`.colorPreset(p).seed(s)`): the seed rides over the preset, a none of
 * either leaves the other, and both none draw the view in the colour of what is around it. Each is kept apart so one cannot erase the other.
 * A screen's colour (below) is a claim laid over what the view it is claimed for owns, and wins while it is there.
 */
const ownColour = new WeakMap<HTMLElement, Recipe>();
const claimsOn = new WeakMap<HTMLElement, Claim[]>();

/** The recipe a view draws: its own, over the colour in scope when it only tunes one (a contrast, a variant, an accent) and names none. */
function effective(target: HTMLElement, own: Recipe | undefined): Recipe | undefined {
  if (isEmpty(own)) return undefined;
  if (hasBase(own)) return own;
  const above = target.parentElement
    ?.closest<HTMLElement>('[data-bloom-scope]')
    ?.getAttribute('data-bloom-scope');
  const inherited = (above && recipeOf.get(above)) || { preset: 'oxy' };
  return {
    ...inherited,
    ...Object.fromEntries(
      PARTS.filter((part) => own![part] !== undefined).map((part) => [part, own![part]]),
    ),
  };
}

const redraws = new WeakMap<HTMLElement, () => void>();
/** The one redraw of a view that waits for the seed engine (once, however often it asks). */
function redraw(target: HTMLElement): () => void {
  let run = redraws.get(target);
  if (!run) {
    run = () => applyColour(target);
    redraws.set(target, run);
  }
  return run;
}

function applyColour(target: HTMLElement): void {
  const stack = claimsOn.get(target);
  const own = stack?.length ? stack[stack.length - 1] : ownColour.get(target);
  const recipe = effective(target, own);
  // A colour still being solved: the view is not shown until it is, and is drawn in it then. A screen's claim laid on this view (its panel,
  // the shell, the page) is not the view's own: the view keeps the colour it wears until the claim's palette is there, never hidden, which
  // for a claim on the page hid the whole page (a profile opened before the solver came blanked the app for the time it took to load).
  if (awaitsSolver(recipe, redraw(target))) {
    if (!stack?.length) target.setAttribute('data-bloom-colour-pending', '');
  } else {
    target.removeAttribute('data-bloom-colour-pending');
    const palette = recipe && paletteOf(recipe);
    if (recipe && palette) target.setAttribute('data-bloom-scope', scopeOf(recipe, palette));
    else target.removeAttribute('data-bloom-scope');
  }
  // A view that only tunes the colour in scope draws over whatever that is now: the colour around it changing (a screen's claim, the app's) draws it again.
  if (!isEmpty(own) && !hasBase(own)) target.setAttribute('data-bloom-tunes', '');
  else target.removeAttribute('data-bloom-tunes');
  for (const inner of Array.from(target.querySelectorAll<HTMLElement>('[data-bloom-tunes]'))) {
    if (inner !== target) applyColour(inner);
  }
  // A screen's claim on the page (or its end) is the browser's chrome too; the app's own colour is, with what the page remembers (`recordPage`).
  if (isPage(target)) syncChrome();
}

/**
 * A screen lends its palette to its panel and, by default, to the page behind it.
 * Deck, PanelRow, dialogs and AppShell with independentPanelColors keep claims local.
 * When the screen leaves, each target recovers its original palette.
 */
interface Claim extends Recipe {
  targets?: HTMLElement[];
  schemeTarget?: HTMLElement | null;
  released?: boolean;
}

const claimOf = new WeakMap<HTMLElement, Claim>();

// The toolbar is the viewport's sibling. Only the actual content of a screen (or
// the screen itself) lends its scheme to its chrome, never a row or a media control.
function schemeTarget(view: HTMLElement): HTMLElement | null {
  if (!view.isConnected || !ownScheme.has(view) || isCovered(view)) return null;
  let host = view;
  while (host.parentElement?.matches('.bl-top-toolbar-viewport, .bl-bottom-toolbar-viewport')) {
    const screen = host.parentElement.parentElement;
    if (!screen || screen.dataset.bottomToolbarScope === 'panel') break;
    host = screen;
  }
  if (!host.matches('.bl-top-toolbar-screen, .bl-bottom-toolbar-screen')) return null;
  return host.closest<HTMLElement>('.bl-deck-panel, .bl-card-panel, .bl-dialog') ?? host;
}

function syncScheme(view: HTMLElement, claim: Claim): void {
  const target = claim.released ? null : schemeTarget(view);
  const previous = claim.schemeTarget;
  if (previous === target) return;
  if (previous) {
    const stack = schemeClaims.get(previous);
    const index = stack?.indexOf(view) ?? -1;
    if (stack && index >= 0) stack.splice(index, 1);
    applyScheme(previous);
  }
  claim.schemeTarget = target;
  if (target && target !== view) {
    const stack = schemeClaims.get(target) ?? [];
    stack.push(view);
    schemeClaims.set(target, stack);
    applyScheme(target);
  }
}

/**
 * The screen host a view is (a view with screen chrome, `.title(…)`, is its own screen host, the colour named after it) or is the content of (its wrappers
 * hold nothing else), or null when the view is not a screen.
 */
function screenHost(view: HTMLElement): HTMLElement | null {
  if (view.classList.contains('bl-top-toolbar-screen')) return view;
  let top = view;
  for (;;) {
    const parent = top.parentElement;
    if (!parent) return null;
    if (parent.classList.contains('bl-top-toolbar-screen')) return parent;
    if (!parent.classList.contains('bl-top-toolbar-viewport') && parent.children.length !== 1)
      return null;
    top = parent;
  }
}

function claimTargets(view: HTMLElement): HTMLElement[] {
  const doc = globalThis.document;
  const host = doc && screenHost(view);
  // A screen a stack keeps covered claims nothing: the colour is the screen's in front.
  if (!host || isCovered(host)) return [];
  // A dialog is its screens' panel and keeps their colour to itself (the kit's `DialogFrame` `colorPreset`): the page behind it keeps its own.
  const panel = host.closest<HTMLElement>('.bl-deck-panel, .bl-card-panel, .bl-dialog');
  const targets = panel ? [panel] : [];
  // Side-by-side ShellPanels own their screens independently. A release or profile
  // may change the colour of its own toolbar, never the sidebar or the next panel.
  if (
    !host.closest(
      '.bl-deck-panel, .bl-dialog, [data-bl-id="app-shell-panels"], [data-bl-id="app-shell-panel-colors"]',
    )
  ) {
    // The shell takes it: the page, and every view around the screen that has a colour of its own (the app's root view says its own preset), which would
    // otherwise keep reading its variables under the page's and leave the sidebar, the rail and the bars in the app's colour.
    targets.push(doc.documentElement);
    for (let up = host.parentElement; up; up = up.parentElement) {
      const own = ownColour.get(up);
      if (hasBase(own)) targets.push(up);
    }
  }
  return targets;
}

/** The claim leaves the targets it is on (it is about to be laid on others). */
function leaveTargets(claim: Claim): void {
  for (const target of claim.targets ?? []) {
    const stack = claimsOn.get(target);
    const at = stack?.indexOf(claim) ?? -1;
    if (stack && at >= 0) stack.splice(at, 1);
    applyColour(target);
  }
}

function syncClaim(claim: Claim): void {
  const wants = !claim.released && !isEmpty(claim);
  for (const target of claim.targets ?? []) {
    const stack = claimsOn.get(target) ?? [];
    const at = stack.indexOf(claim);
    if (wants && at < 0) stack.push(claim);
    if (!wants && at >= 0) stack.splice(at, 1);
    claimsOn.set(target, stack);
    applyColour(target);
  }
}

/** The claims that are alive: each keeps its targets right as the page's structure changes (a stack moved from one layout to another, a view attached late). */
const live = new Set<{ view: HTMLElement; claim: Claim }>();
let watcher: MutationObserver | undefined;

const sameTargets = (a: readonly HTMLElement[], b: readonly HTMLElement[]) =>
  a.length === b.length && a.every((target, i) => target === b[i]);

function retarget(view: HTMLElement, claim: Claim): void {
  if (claim.released) return;
  syncScheme(view, claim);
  const next = claimTargets(view);
  if (claim.targets && sameTargets(claim.targets, next)) return;
  leaveTargets(claim);
  claim.targets = next;
  syncClaim(claim);
}

/**
 * One observer of the page's structure for every claim: a claim's targets are what is around its screen NOW (its panel, the shell and the views of a colour
 * around it), so whenever the tree changes they are worked out again, and a claim made before its screen was in the page, or one whose stack is moved
 * (Deck on or off), lands where the screen is. The work is a walk up from the screen when the tree changes, and nothing while it does not.
 */
function watch(): void {
  if (watcher || typeof MutationObserver === 'undefined') return;
  watcher = new MutationObserver(() => {
    for (const { view, claim } of live) retarget(view, claim);
  });
  watcher.observe(globalThis.document.documentElement, { childList: true, subtree: true });
  // A screen covered or in front again changes no structure: its claim leaves the page, or comes back to it.
  onCoveredChange(() => {
    for (const { view, claim } of live) retarget(view, claim);
  });
}

/**
 * Opens the view's claim, once, in the owner that builds the view (not in a computation of a value, which runs again): the claim ends with that owner.
 */
export function startClaim(view: HTMLElement): void {
  if (claimOf.has(view)) return;
  const made: Claim = {};
  claimOf.set(view, made);
  const entry = { view, claim: made };
  live.add(entry);
  watch();
  queueMicrotask(() => retarget(view, made));
  onCleanup(() => {
    made.released = true;
    live.delete(entry);
    syncScheme(view, made);
    syncClaim(made);
  });
}

/** Sets one part of the view's claim (`undefined` takes it back). */
export function claimColour(
  view: HTMLElement,
  part: keyof Recipe,
  value: string | number | undefined,
): void {
  const claim = claimOf.get(view);
  if (!claim) return;
  (claim as Record<string, unknown>)[part] = value;
  if (claim.targets) syncClaim(claim);
}

/** Sets one part of the view's own colour (`undefined` takes it back); the view and what is inside it are drawn in the recipe the parts make. */
export function setColour(
  target: HTMLElement,
  part: keyof Recipe,
  value: string | number | undefined,
): void {
  checkRecipePart(part, value);
  prefetchSolver();
  ownColour.set(target, { ...ownColour.get(target), [part]: value });
  applyColour(target);
  // A view built before it is in the page has no colour around it yet: the one it tunes is read once it is.
  if (!hasBase(ownColour.get(target))) queueMicrotask(() => applyColour(target));
  if (isPage(target)) recordPage();
}

/** A preset's name must be one the engine knows; a seed is given over it (the view names none while it has one). */
export function setPreset(target: HTMLElement, preset: string | undefined): void {
  setColour(target, 'preset', preset);
}

export function setSeed(target: HTMLElement, seed: string | undefined): void {
  setColour(target, 'seed', seed);
}

// ---- the presets by name (`stdlib/Bloom/ColorPresets.bloom`) ----------------------------------------
//
// What an app needs to offer a colour: the registry's names in its order, who may wear which (the theme's `gate`), and the token a persisted name stands for. They are the
// engine's own lists (`APP_COLOR_NAMES`, `HANDLE_COLOR_NAMES`, `PREMIUM_COLOR_NAMES`), so a preset added or gated there is one here with nothing written twice.

/** Every preset's persisted name, in the registry's order. */
export const colorPresetNames = (): string[] => [...APP_COLOR_NAMES];

/** The presets only the account whose handle is their name may wear. */
export const handleColorPresetNames = (): string[] => [...HANDLE_COLOR_NAMES];

/** The presets sold with a subscription. */
export const premiumColorPresetNames = (): string[] => [...PREMIUM_COLOR_NAMES];

/** The preset a persisted name stands for, which on the DOM is the name itself (`.colorPreset` takes it); none for a name that is no preset (one since removed). */
export const colorPresetNamed = (name: string): string | undefined =>
  APP_COLOR_NAMES.includes(name) ? name : undefined;
