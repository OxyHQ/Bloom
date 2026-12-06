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
 */
const ownColour = new WeakMap<HTMLElement, { preset?: string; seed?: string }>();

function applyColour(target: HTMLElement): void {
  const own = ownColour.get(target);
  if (own?.seed !== undefined) {
    target.setAttribute('data-bloom-scope', scopeOf(`seed:${own.seed}`, seeds(own.seed)));
  } else if (own?.preset !== undefined) {
    target.setAttribute('data-bloom-scope', scopeOf(`preset:${own.preset}`, presets(own.preset)));
  } else {
    target.removeAttribute('data-bloom-scope');
  }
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
