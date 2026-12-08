// A view's own colour scheme and recipe (`.colorScope`, `.colorPreset`, `.seed`): the view and what is
// inside it drawn in them, the rest of the theme kept, as Kotlin's `ColorScope` draws them.
//
// The theme is CSS variables (`light-dark()` colours) and the paints baked from them (a surface's
// depths, the buttons, a dialog), so a scope is the variables and paints the view's palette gives,
// set for the view (`data-bloom-scope`), and everything inside reads them. The palette is solved here, where
// the page runs, by Bloom's own engine (`paint-engine.generated.js`: the module the React host reads) and
// the same `domStyleParts` that bakes the page's stylesheet, so any preset or any colour works and a page that
// names none carries none of it. A theme on the app's root view is the page's too (its background and what
// shows past the view), as the root's is on Android.
import { onCleanup } from './reactive';
import * as engine from './paint-engine.generated';
import { domStyleParts, modeRules, scopedModes } from './paint';
import { DOM_PAINT_SPEC } from './structure.generated';

type Mode = 'light' | 'dark';
type Theme = ReturnType<typeof engine.buildTheme>;

interface Palette {
  /** Resolves the palette's theme, light or dark. */
  readonly theme: (mode: Mode) => Theme;
  /** The scope's variables, per mode. */
  readonly vars: (mode: Mode) => Record<string, string>;
}

const presets = (name: string): Palette => ({
  theme: (mode) => engine.buildTheme(name as never, mode),
  vars: (mode) => engine.buildScopeVars(name as never, mode),
});

const seeds = (seed: string): Palette => ({
  theme: (mode) => engine.buildThemeFromSeed(seed, mode),
  vars: (mode) => engine.buildSeedScopeVars({ seed, mode }),
});

const injected = new Map<string, string>();
let next = 0;

/**
 * Adds the paints of `palette` to the page, once, under a scope name the view carries (`data-bloom-scope`),
 * and returns the name: its variables (the engine's, the `--color-*` aliases left out: the DOM does not read
 * them) and the paints `domStyleParts` bakes (surfaces, dialogs, menus, every button style and tone).
 */
function scopeOf(key: string, palette: Palette): string {
  const held = injected.get(key);
  if (held) return held;
  const name = `scope-${++next}`;
  const root = `[data-bloom-scope="${name}"]`;
  const doc = globalThis.document;
  const variables = (mode: Mode) =>
    Object.fromEntries(
      Object.entries(palette.vars(mode)).filter(
        ([k]) => k.startsWith('--') && !k.includes('chart') && !k.startsWith('--color-'),
      ),
    );
  const parts = (button?: { style: string; tone: string }) =>
    domStyleParts(
      {
        spec: DOM_PAINT_SPEC as never,
        theme: palette.theme,
        active: { mode: 'system', root, button },
      },
      engine as never,
    );
  const css = [
    // The variables per mode, as the page's `:root` carries them.
    scopedModes(
      modeRules((r) => r, variables),
      root,
    ),
    ...parts(),
    ...DOM_PAINT_SPEC.buttonStyle.flatMap((style) =>
      DOM_PAINT_SPEC.tone.flatMap((tone) => parts({ style, tone })),
    ),
  ].join('\n');
  const style = doc.createElement('style');
  style.setAttribute('data-bloom-scope-style', name);
  style.textContent = css;
  doc.head.appendChild(style);
  injected.set(key, name);
  return name;
}

/**
 * The page's root element, when `view` is the app's root view: what the entry mounted into `#root`, or a view that is all there is of it (a struct's own
 * wrapper holds it and nothing else), as `MentionWebApp`'s shell is.
 */
function page(view: HTMLElement): HTMLElement | null {
  let top: HTMLElement = view;
  while (top.parentElement && top.parentElement.id !== 'root') {
    if (top.parentElement.children.length !== 1) return null;
    top = top.parentElement;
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

export function setScheme(target: HTMLElement, mode: string | undefined): void {
  target.style.colorScheme = mode ?? '';
  if (mode === undefined) target.removeAttribute('data-bloom-scheme');
  else target.setAttribute('data-bloom-scheme', mode);
}

/**
 * A view's colour is one scope from its preset and its seed together (`.colorPreset(p).seed(s)`): the seed rides over the preset, a none of
 * either leaves the other, and both none draw the view in the colour of what is around it. Each is kept apart so one cannot erase the other.
 * A screen's colour (below) is a claim laid over what the view it is claimed for owns, and wins while it is there.
 */
const ownColour = new WeakMap<HTMLElement, { preset?: string; seed?: string }>();
const claimsOn = new WeakMap<HTMLElement, Claim[]>();

function applyColour(target: HTMLElement): void {
  const stack = claimsOn.get(target);
  const own = stack?.length ? stack[stack.length - 1] : ownColour.get(target);
  if (own?.seed !== undefined) {
    target.setAttribute('data-bloom-scope', scopeOf(`seed:${own.seed}`, seeds(own.seed)));
  } else if (own?.preset !== undefined) {
    target.setAttribute('data-bloom-scope', scopeOf(`preset:${own.preset}`, presets(own.preset)));
  } else {
    target.removeAttribute('data-bloom-scope');
  }
}

/**
 * A screen's colour (Bloom `Screen`'s `colorPreset` / `seed`) reaches past the screen: its panel, and, outside a Deck, the shell around it (the
 * page: sidebar, bars and background), restored when the screen leaves. In a Deck each panel keeps its own, so a profile opened in one panel
 * colours that panel alone. The claim is the screen's, laid over what its targets own and taken back with it.
 */
interface Claim {
  preset?: string;
  seed?: string;
  targets?: HTMLElement[];
  released?: boolean;
}

const claimOf = new WeakMap<HTMLElement, Claim>();

/** The screen host a view is the content of (its wrappers hold nothing else), or null when the view is not a screen. */
function screenHost(view: HTMLElement): HTMLElement | null {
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
  const host = screenHost(view);
  if (!host) return [];
  const panel = host.closest<HTMLElement>('.bl-deck-panel, .bl-card-panel');
  const targets = panel ? [panel] : [];
  if (!host.closest('.bl-deck-panel')) {
    // The shell takes it: the page, and every view around the screen that has a colour of its own (the app's root view says its own preset), which would
    // otherwise keep reading its variables under the page's and leave the sidebar, the rail and the bars in the app's colour.
    targets.push(globalThis.document.documentElement);
    for (let up = host.parentElement; up; up = up.parentElement) {
      const own = ownColour.get(up);
      if (own && (own.preset !== undefined || own.seed !== undefined)) targets.push(up);
    }
  }
  return targets;
}

/** The claim leaves the targets it was on (it is about to be laid on others). */
function leaveTargets(claim: Claim): void {
  for (const target of claim.targets ?? []) {
    const stack = claimsOn.get(target);
    const at = stack?.indexOf(claim) ?? -1;
    if (stack && at >= 0) stack.splice(at, 1);
    applyColour(target);
  }
}

function syncClaim(claim: Claim): void {
  const wants = !claim.released && (claim.preset !== undefined || claim.seed !== undefined);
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
  const next = claimTargets(view);
  if (claim.targets && sameTargets(claim.targets, next)) return;
  leaveTargets(claim);
  claim.targets = next;
  syncClaim(claim);
}

/**
 * One observer of the page's structure for every claim: a claim's targets are what is around its screen NOW (its panel, the shell and the views of a colour around it), so
 * whenever the tree changes they are worked out again, and a claim made before its screen was in the page, or one whose stack is moved (Deck on or off), lands where the screen is.
 * The work is a walk up from the screen when the tree changes, and nothing while it does not.
 */
function watch(): void {
  if (watcher || typeof MutationObserver === 'undefined') return;
  watcher = new MutationObserver(() => {
    for (const { view, claim } of live) retarget(view, claim);
  });
  watcher.observe(globalThis.document.documentElement, { childList: true, subtree: true });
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
    syncClaim(made);
  });
}

/** Sets one part of the view's claim (`undefined` takes it back). */
export function claimColour(
  view: HTMLElement,
  part: 'preset' | 'seed',
  value: string | undefined,
): void {
  const claim = claimOf.get(view);
  if (!claim) return;
  claim[part] = value;
  if (claim.targets) syncClaim(claim);
}

/** A preset's name must be one the engine knows; a seed is given over it (the view names none while it has one). */
export function setPreset(target: HTMLElement, preset: string | undefined): void {
  ownColour.set(target, { ...ownColour.get(target), preset });
  applyColour(target);
}

export function setSeed(target: HTMLElement, seed: string | undefined): void {
  ownColour.set(target, { ...ownColour.get(target), seed });
  applyColour(target);
}

// ---- the presets by name (`stdlib/Bloom/ColorPresets.bloom`) ----------------------------------------
//
// What an app needs to offer a colour: the registry's names in its order, who may wear which (the theme's `gate`), and the token a persisted name stands for. They are the
// engine's own lists (`APP_COLOR_NAMES`, `HANDLE_COLOR_NAMES`, `PREMIUM_COLOR_NAMES`), so a preset added or gated there is one here with nothing written twice.

/** Every preset's persisted name, in the registry's order. */
export const colorPresetNames = (): string[] => [...engine.APP_COLOR_NAMES];

/** The presets only the account whose handle is their name may wear. */
export const handleColorPresetNames = (): string[] => [...engine.HANDLE_COLOR_NAMES];

/** The presets sold with a subscription. */
export const premiumColorPresetNames = (): string[] => [...engine.PREMIUM_COLOR_NAMES];

/** The preset a persisted name stands for, which on the DOM is the name itself (`.colorPreset` takes it); none for a name that is no preset (one since removed). */
export const colorPresetNamed = (name: string): string | undefined =>
  (engine.APP_COLOR_NAMES as readonly string[]).includes(name) ? name : undefined;
