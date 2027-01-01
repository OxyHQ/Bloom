// BloomUI's modifiers on the DOM (ADR 0004). `m$name(node, …args)` applies `.name(…)` to the node
// a chain built and returns it (or the element that wraps it). An argument is a value or a getter
// (bound with one computation). Token values come from `spec/language.json`'s scales
// (`tokens.generated.ts`), written through the CSSOM, which a `style-src 'self'` CSP allows; a
// colour role is its theme variable. A node's own modifier (`.size` on a button, `.title` on a
// section) is that element's `$own` handler.

import { splitLine } from './text-truncation';
import { selectionStarts } from './selection-drag';
export { m$selectionItem, m$onSelectionDrag } from './selection-drag';
import { glass } from './glass';
import {
  declareToolbarMode,
  declaresHidden,
  frontToolbarMode,
  fullScreenPresented,
  OWN_BAR,
  hiddenWithin,
  OWN_BAR_OVER_TABS,
} from './bottom-toolbar-mode';
import { innerControl, markPressable, yieldToInner } from './inner-press';
import { attachTopToolbar, TopToolbar, measureReadingEdge, setToolbarCanvas } from './top-toolbar';
import { registerGlassSource, registerMatchedGeometry } from './glass-presentation';
import { registerSharedElement } from './shared-element';
import {
  bind,
  el,
  element,
  growInLabel,
  heighten,
  insert,
  itemPresence,
  widen,
  type Child,
  type Node,
} from './core';
import { TRANSITIONS } from './transition';
import { imageSeed, knownImageSeed } from './image-seed';
import type { BloomElement, DialogAnchor } from './nodes';
import type { ErrorBoundaryContext } from './error-boundary';
import { disable, ownCall, stopInherited } from './environment';
import { $derive, $r, $v, context, effect, isGetter, onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';
import {
  claimColour,
  givePalette,
  scopeTo,
  startClaim,
  setColour,
  setScheme,
  type Recipe,
} from './theme';
import { mountAliaLight } from './alia-light';
import { animate, type AnimationValue } from './timing';
import { contentTransition } from './content-transition';
import {
  documentLanguage,
  documentLink,
  documentMeta,
  documentStructuredData,
  documentTitle,
} from './document-head';
import { keyboardShortcut } from './shortcuts';
import { focusedBinding, type FocusBinding } from './focus';
import { keepNavigationFocus } from './focus-target';
import { drawConcentric, recordCornerRadii, recordCorners, recordEdges } from './concentric';
import { boundedHost, childrenChanged, styleChanged } from './marks';
import { panelRow, requestPanel } from './panel-layout';
import { refusedLink } from './open-url';
import { followAppLink } from './navigation';

type Css = Partial<Record<string, string>>;

function style(e: HTMLElement, css: Css): void {
  for (const [k, v] of Object.entries(css)) {
    if (v !== undefined) e.style.setProperty(k, v);
  }
}

function bindStyle<T>(e: HTMLElement, value: Value<T>, css: (v: T) => Css): void {
  let last: Css = {};
  bind(value, (v) => {
    for (const k of Object.keys(last)) e.style.removeProperty(k);
    last = css(v);
    style(e, last);
    // The stack it is in reads its children's inline style (a child that grows, one that is the column's width: `marks.ts`).
    styleChanged(e);
  });
}

export const px = (v: number | string): string => (typeof v === 'number' ? `${v}px` : v);

/** A space token (`md`), a number (points), or a CSS length as written (`"20px"`). */
export function space(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const t = tokens.space[v];
  if (t !== undefined) return px(t);
  return /^\d+(\.\d+)?$/.test(v) ? `${v}px` : v;
}

export function length(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const t = tokens.length[v];
  if (t !== undefined) return String(t);
  return space(v);
}

export function color(v: string | null | undefined): string | undefined {
  if (v == null) return undefined;
  const known = tokens.colors[v];
  if (known !== undefined) return known;
  // A role at an opacity (`"primary/10"`, `"foreground/50"`): the role's colour at that percent, over nothing (`color-mix`), as Android paints it (`.copy(alpha: 0.10)`).
  const slash = v.indexOf('/');
  if (slash > 0) {
    const base = tokens.colors[v.slice(0, slash)];
    const opacity = Number(v.slice(slash + 1));
    if (base !== undefined && Number.isFinite(opacity) && opacity >= 0 && opacity <= 100)
      return `color-mix(in srgb, ${base} ${opacity}%, transparent)`;
  }
  return v;
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * `Color(hex: s)` of a `.bloom` file with a computed `s`: the hex itself, which CSS paints, or
 * transparent when it is no hex (a colour read from data must not stop the view drawing). A
 * literal is checked by bloomc and written as the string.
 */
export function colorHex(hex: string): string {
  return HEX.test(hex) ? hex.toLowerCase() : 'transparent';
}

/** `Color(red:green:blue:opacity:)` of a `.bloom` file: each channel from 0 to 1, clamped, as a hex. */
export function colorRGB(red: number, green: number, blue: number, opacity = 1): string {
  const byte = (channel: number) =>
    Math.round(Math.min(1, Math.max(0, Number.isNaN(channel) ? 0 : channel)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${byte(red)}${byte(green)}${byte(blue)}${opacity >= 1 ? '' : byte(opacity)}`;
}

/**
 * `Color(mix: a, with: b, by: t)` of a `.bloom` file: `a` mixed toward `b` by the fraction `t`
 * (0 is `a`, 1 is `b`, clamped), as CSS's `color-mix(in srgb, …)`. Either colour is a role (kept
 * as its theme variable, so the mix follows the scheme and the preset) or any CSS colour, another
 * mix included; the browser does the maths when it paints, nothing is measured here.
 */
export function colorMix(a: string, b: string, by: number): string {
  const share = Number.isNaN(by) ? 0 : Math.min(1, Math.max(0, by));
  // Two decimals of a percent are far below what a pixel shows, and keep float noise out of the CSS.
  const keep = Number(((1 - share) * 100).toFixed(2));
  return `color-mix(in srgb, ${color(a) ?? 'transparent'} ${keep}%, ${color(b) ?? 'transparent'})`;
}

/**
 * `Color(light: a, dark: b)` of a `.bloom` file: `a` in the light scheme, `b` in the dark one, as
 * CSS's `light-dark()`, which the page's `color-scheme` answers (Bloom's themes set it, so a view
 * under a forced light or dark scope follows that scope). Either colour is a role (kept as its
 * theme variable) or any CSS colour, a mix included.
 */
export function colorPair(light: string, dark: string): string {
  return `light-dark(${color(light) ?? 'transparent'}, ${color(dark) ?? 'transparent'})`;
}

const ALL: readonly string[] = ['top', 'right', 'bottom', 'left'];
export const EDGES: Record<string, readonly string[]> = {
  all: ['top', 'right', 'bottom', 'left'],
  horizontal: ['inline-start', 'inline-end'],
  vertical: ['top', 'bottom'],
  top: ['top'],
  bottom: ['bottom'],
  leading: ['inline-start'],
  trailing: ['inline-end'],
  left: ['left'],
  right: ['right'],
};

/** `.padding(.md)`, `.padding(.horizontal, .lg)`, `.padding(12)`. */
function edged(
  property: 'padding' | 'margin',
  a: Value<unknown>,
  b?: Value<unknown>,
): (e: HTMLElement) => void {
  return (e) => {
    const edge = b === undefined ? 'all' : String($v(a));
    const value = b === undefined ? a : b;
    const sides = EDGES[edge] ?? ALL;
    bindStyle(e, value, (v) => {
      const len = space(v as string | number);
      // The room a padding leaves is part of the shape a concentric view inside takes its corners from (`concentric.ts`).
      if (property === 'padding') {
        recordEdges(e, 'pad', sides, len);
        const safe = safePaddings.get(e);
        if (safe) {
          for (const side of sides) {
            safe.base.delete(side);
            if (len !== undefined) safe.base.set(side, len);
          }
          applySafePadding(e, safe);
          return {};
        }
      }
      return Object.fromEntries(sides.map((s) => [`${property}-${s}`, len]));
    });
  };
}

export function m$padding(node: Node, a: Value<unknown> = 'md', b?: Value<unknown>): BloomElement {
  let e = element(node);
  // A node that pads its own content (a dialog's panel) takes it.
  if (b === undefined && ownCall(e, 'padding', [a])) return e;
  // A padding after a paint is outside it: the painted element is wrapped.
  if (e.$painted) {
    // ...as wide as the view it pads when that one fills the width (`bl-wide`, `core.ts`).
    const outer: BloomElement = el(
      'div',
      e.classList.contains('bl-fill-w') || e.classList.contains('bl-wide')
        ? 'bl-v bl-wide'
        : 'bl-v',
    );
    outer.appendChild(e);
    childrenChanged(outer);
    outer.$control = e.$control ?? e;
    e = outer;
  }
  edged('padding', a, b)(e);
  return e;
}

export function m$margin(node: Node, a: Value<unknown>, b?: Value<unknown>): BloomElement {
  const e = element(node);
  edged('margin', a, b)(e);
  return e;
}

export function m$spacing(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  // An avatar group's own: the gap of its row layout, not the CSS gap.
  if (ownCall(e.$control ?? e, 'spacing', [v])) return e;
  bindStyle(e, v, (s) => ({ gap: space(s) }));
  // A stack that spaces its children owns the room between them: a grouped section in it keeps no room of its own (`nodes.css`).
  bind(v, (s) => {
    const gap = space(s);
    e.classList.toggle('bl-gapped', gap != null && parseFloat(gap) > 0);
  });
  return e;
}

export const ALIGN: Record<string, string> = {
  leading: 'flex-start',
  trailing: 'flex-end',
  top: 'flex-start',
  bottom: 'flex-end',
  firstTextBaseline: 'baseline',
  lastTextBaseline: 'last baseline',
};

export function m$align(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  // A hover card's own: how it lines up with its trigger, not its children's cross axis.
  if (ownCall(e, 'align', [v])) return e;
  bindStyle(e, v, (a) => ({ 'align-items': ALIGN[a] ?? String(tokens.alignment[a] ?? a) }));
  return e;
}

export const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  between: 'space-between',
  spaceBetween: 'space-between',
  around: 'space-around',
  spaceAround: 'space-around',
  evenly: 'space-evenly',
  spaceEvenly: 'space-evenly',
};

export function m$justify(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (j) => ({ 'justify-content': JUSTIFY[j] ?? j }));
  return e;
}

export function m$alignSelf(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (a) => ({ 'align-self': ALIGN[a] ?? String(tokens.alignment[a] ?? a) }));
  return e;
}

export type Frame = Partial<
  Record<'width' | 'height' | 'minWidth' | 'maxWidth' | 'minHeight' | 'maxHeight', string | number>
>;
export const FRAME: Record<keyof Frame, string> = {
  width: 'width',
  height: 'height',
  minWidth: 'min-width',
  maxWidth: 'max-width',
  minHeight: 'min-height',
  maxHeight: 'max-height',
};

/** `.frame(width: .full)`, `.frame(maxWidth: "480")`, `.frame(.full)`. */
export function m$frame(
  node: Node,
  a: Value<Frame | string | number>,
  b?: Value<string | number>,
): BloomElement {
  const e = element(node);
  // A node whose frame is its own panel's (a dialog's width and ceiling) takes it.
  if (ownCall(e, 'frame', b === undefined ? [a] : [a, b])) return e;
  // A view with a width of its own (`bl-w`) stops the stacks around a full child from filling past it; a full one fills them (`core.ts`'s `widen`).
  const sized = (width: unknown) => {
    const full = String(width) === 'full';
    e.classList.toggle('bl-w', width !== undefined && !full);
    if (width !== undefined && !full) e.classList.remove('bl-wide');
    return full;
  };
  // The same for the height: `bl-own-h` stops the stacks around a full child from filling past it (`core.ts`'s `heighten`).
  const tall = (height: unknown) => {
    const full = String(height) === 'full';
    e.classList.toggle('bl-own-h', height !== undefined && !full);
    if (height !== undefined && !full) e.classList.remove('bl-tall');
    return full;
  };
  const filled = () => {
    if (e.classList.contains('bl-fill-w')) widen(e.parentElement);
    if (e.classList.contains('bl-fill-h')) heighten(e.parentElement);
  };
  // A width that is a share of what the view is in (`"45%"`), told to the layer it may be placed in: in a ZStack's layer (`.layerAlignment`)
  // the share is of the stack, as Compose and SwiftUI measure it, not of the room the layer's grid gives the view (`gestures.ts`, `nodes.css`).
  const share = (css: Css, width: unknown) => {
    const percent = /^(\d+(?:\.\d+)?)%$/.exec(
      width === undefined ? '' : (length(width as string) ?? ''),
    );
    const part = percent && Number(percent[1]) < 100 ? percent[1] : undefined;
    e.classList.toggle('bl-share-w', part !== undefined);
    if (part !== undefined) css['--bl-share-w'] = part;
    return css;
  };
  bindStyle(e, a, (f) => {
    if (typeof f !== 'object' || f === null) {
      e.classList.remove('bl-capped-w');
      e.classList.toggle('bl-fill-w', sized(f));
      const height = b === undefined ? undefined : $v(b);
      e.classList.toggle('bl-fill-h', tall(height));
      filled();
      const css: Css = { width: length(f) };
      if (b !== undefined) css.height = length(height);
      return share(css, f);
    }
    const css: Css = {};
    for (const [k, v] of Object.entries(f)) {
      const prop = FRAME[k as keyof Frame];
      if (prop) css[prop] = length(v);
    }
    share(css, f.width);
    // A flexible frame (`maxWidth` with no width) is as wide as its parent offers up to its maximum, and sits in the middle of
    // what is left, as SwiftUI places it: the content column of a wide screen is centred.
    // A fractional maximum (`"4/5"`, `"80%"`) is the other flexible frame: the view hugs its content up to that share of its parent (a bubble).
    const fractional =
      typeof f.maxWidth === 'string' &&
      f.maxWidth !== 'full' &&
      /%$/.test(length(f.maxWidth) ?? '');
    e.classList.toggle(
      'bl-max-w',
      f.maxWidth !== undefined && f.width === undefined && !fractional,
    );
    e.classList.toggle('bl-max-frac', fractional && f.width === undefined);
    // A full width with a ceiling still widens the parent. Once the ceiling is
    // reached it is the parent's alignment that positions the narrower frame.
    e.classList.toggle(
      'bl-capped-w',
      f.width === 'full' && f.maxWidth != null && f.maxWidth !== 'full',
    );
    // `maxWidth: .full` or `maxHeight: .full` is a view that fills what it is in: in a ZStack, which centres what it holds, it stretches.
    e.classList.toggle(
      'bl-fill-w',
      sized(f.width) ||
        (f.maxWidth !== undefined && f.width === undefined && String(f.maxWidth) === 'full'),
    );
    // `height: .full` or `maxHeight: .full` fills the height its column has left, the row's or the cell's (`bl-fill-h`, `nodes.css`).
    e.classList.toggle(
      'bl-fill-h',
      tall(f.height) ||
        (f.maxHeight !== undefined && f.height === undefined && String(f.maxHeight) === 'full'),
    );
    filled();
    return css;
  });
  // A share that changes once the view is placed in a layer places it again (the layer's column is the share), once its style is written.
  if (isGetter(a)) bind(a, () => queueMicrotask(() => e.$shareChanged?.()));
  return e;
}

/** A child that grows marks itself, so the stack that holds it can fill the room its parent gives (a SwiftUI stack with a flexible child does). */
function markGrows(e: HTMLElement, grow: unknown) {
  const n = Number.parseFloat(String(grow));
  e.toggleAttribute('data-grows', Number.isFinite(n) && n > 0);
  // Already in a button's label (told to grow after it was placed): the label is the button's row (`core.ts`, `growInLabel`).
  if (e.hasAttribute('data-grows')) growInLabel(e.parentElement);
}

export function m$flex(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (f) => {
    const known = tokens.flex[String(f)];
    markGrows(e, known ? known[0] : f);
    if (known)
      return {
        'flex-grow': String(known[0]),
        'flex-shrink': known[1] == null ? undefined : String(known[1]),
        'flex-basis': known[2] ?? undefined,
      };
    return { flex: String(f) };
  });
  return e;
}

export function m$grow(node: Node, v: Value<number | string> = 1): BloomElement {
  const e = element(node);
  bindStyle(e, v, (g) => {
    markGrows(e, g);
    return { 'flex-grow': String(g) };
  });
  return e;
}

/**
 * Width divided by height, just as on React Native and Compose. A view as tall as its room (`.frame(height: .full)` before it) takes its
 * width from the ratio, as SwiftUI's and Compose's do: it has a width of its own, so a child that fills the width (a picture across it)
 * does not widen it to its row (a story's 9:16 card between two arrows).
 */
export function m$aspectRatio(node: Node, value: Value<number>): BloomElement {
  const e = element(node);
  // A view that also sizes itself by the ratio (a video under a ceiling, `video.ts`) takes it.
  if (ownCall(e, 'aspectRatio', [value])) return e;
  bindStyle(e, value, (ratio) => ({
    'aspect-ratio': Number.isFinite(ratio) && ratio > 0 ? String(ratio) : undefined,
  }));
  if (e.classList.contains('bl-fill-h') && !e.classList.contains('bl-fill-w')) {
    e.classList.remove('bl-wide');
    e.classList.add('bl-w');
  } else if (!e.classList.contains('bl-fill-h')) {
    // Its width says its height, a height of its own as `.frame(height:)` gives (`bl-own-h`): a child that fills the height (a picture over
    // it) no longer makes it tall, so it never grows into a taller card's room (a card beside one with an author row) past its ratio.
    e.classList.remove('bl-tall');
    e.classList.add('bl-own-h');
  }
  return e;
}

/** `.basis(length)`: the view's length along its stack's axis before the free room is shared (`flex-basis`). */
export function m$basis(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (b) => ({ 'flex-basis': length(b) }));
  return e;
}

export function m$shrink(node: Node, v: Value<number | string> = 1): BloomElement {
  const e = element(node);
  bindStyle(e, v, (s) => ({
    'flex-shrink': String(tokens.shrink[String(s)] ?? s),
    'min-width': '0',
  }));
  return e;
}

export function m$wrap(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  bindStyle(e, v, (w) => ({ 'flex-wrap': w ? 'wrap' : 'nowrap' }));
  return e;
}

// ---- paint -------------------------------------------------------------------------

export function m$foreground(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  // A node with an ink of its own takes it (an `Option`'s: its segment's or its radio row's label, `segmented.ts`).
  if (ownCall(e, 'foreground', [v])) return e;
  // A field's ink is its words' and its caret's (`--bl-tf-text`, which its input reads), not only the shell's.
  const field = e.classList.contains('bl-tf');
  bindStyle(e, v, (c) =>
    field ? { color: color(c), '--bl-tf-text': color(c) } : { color: color(c) },
  );
  return e;
}
export const m$foregroundStyle = m$foreground;

export function m$background(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  e.$painted = true;
  // A text editor with a background of its own draws no field chrome (`nodes.css`).
  if (e.classList.contains('bl-editor')) e.setAttribute('data-bl-painted', '');
  bind(v, (c) => {
    e.style.setProperty('background-color', color(c) ?? '');
    if (e.parentElement?.classList.contains('bl-top-toolbar-viewport')) {
      const screen = e.parentElement.parentElement;
      if (screen && !screen.style.backgroundColor) setToolbarCanvas(screen, e);
    } else if (e.matches('.bl-top-toolbar-screen, .bl-bottom-toolbar-screen')) {
      setToolbarCanvas(e, e);
    }
    styleChanged(e);
  });
  return e;
}

/** A corner radius token's value (its points, or the CSS the table gives it), or its number; none when it names no step. */
function cornerValue(r: string | number): string | number | undefined {
  if (typeof r === 'number') return r;
  // A rung named by its own value (`"15"`) is not in the generated table: it is the number it spells.
  return tokens.corner[r] ?? (/^\d+(\.\d+)?$/.test(r) ? Number(r) : undefined);
}

/** A corner radius token in points, for the corners set one by one; 0 when it is no number. */
function cornerPx(r: string | number): number {
  const v = cornerValue(r);
  return typeof v === 'number' ? v : 0;
}

/** The four corners a `cornerSide` names, physical in a left-to-right page (`leading` is left), as `concentric.ts` keeps them. */
export const CORNER_SIDES: Record<
  string,
  readonly ('topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft')[]
> = {
  all: ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'],
  top: ['topLeft', 'topRight'],
  bottom: ['bottomLeft', 'bottomRight'],
  leading: ['topLeft', 'bottomLeft'],
  trailing: ['topRight', 'bottomRight'],
  left: ['topLeft', 'bottomLeft'],
  right: ['topRight', 'bottomRight'],
  'top-leading': ['topLeft'],
  'top-trailing': ['topRight'],
  'bottom-leading': ['bottomLeft'],
  'bottom-trailing': ['bottomRight'],
  'top-left': ['topLeft'],
  'top-right': ['topRight'],
  'bottom-left': ['bottomLeft'],
  'bottom-right': ['bottomRight'],
};

/** Each corner's CSS longhand: logical where the side is (`leading` follows the writing direction), physical for `left` and `right`. */
const CORNER_PROPERTY: Record<
  string,
  Record<'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft', string>
> = {
  logical: {
    topLeft: 'border-start-start-radius',
    topRight: 'border-start-end-radius',
    bottomRight: 'border-end-end-radius',
    bottomLeft: 'border-end-start-radius',
  },
  physical: {
    topLeft: 'border-top-left-radius',
    topRight: 'border-top-right-radius',
    bottomRight: 'border-bottom-right-radius',
    bottomLeft: 'border-bottom-left-radius',
  },
};

/** Every `.corner` of a box, in its chain's order: each sets the corners its side names, a later one over an earlier one. */
const CORNER_LAYERS = new WeakMap<HTMLElement, { side: string; radius: number }[]>();

/** The box's four corners from its `.corner` calls, written as the four longhands (never the shorthand, which would reset a later side's). */
// A scroll already clips to its padding box. A rounded corner must not
// turn off scrolling by replacing overflow-y: auto with overflow: hidden.
function selfClipping(e: HTMLElement): boolean {
  return e.classList.contains('bl-scroll') || e.classList.contains('bl-vlist');
}

function drawCornerLayers(e: HTMLElement): void {
  const layers = CORNER_LAYERS.get(e) ?? [];
  const radii = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
  let physical = false;
  for (const layer of layers) {
    if (
      layer.side === 'left' ||
      layer.side === 'right' ||
      layer.side.endsWith('-left') ||
      layer.side.endsWith('-right')
    )
      physical = true;
    for (const corner of CORNER_SIDES[layer.side] ?? CORNER_SIDES.all!)
      radii[corner] = layer.radius;
  }
  const names = CORNER_PROPERTY[physical ? 'physical' : 'logical']!;
  for (const corner of ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const)
    e.style.setProperty(names[corner], px(radii[corner]));
  if (!selfClipping(e)) e.style.overflow = 'hidden';
  recordCornerRadii(e, radii);
  styleChanged(e);
}

/**
 * `.corner(.xl)` rounds every corner; `.corner(.xs, .topTrailing)` the corners its side names, over what an earlier `.corner` gave them, so a
 * chat's bubble in a run is `.corner(.xl).corner(.xsPlus, .trailing)`: round outside, tight where it meets its neighbours.
 */
export function m$corner(
  node: Node,
  v: Value<string | number>,
  side?: Value<string>,
): BloomElement {
  const e = element(node);
  const clip = selfClipping(e) ? {} : { overflow: 'hidden' };
  if (side === undefined && !CORNER_LAYERS.has(e)) {
    bindStyle(e, v, (r) => {
      // `.concentric`: the corners of the shape the view sits in, less the room between them, drawn once the view is in the page (`concentric.ts`).
      // Inside a component that publishes its shape in CSS (a menu, a segmented control), the shared rule rounds it (`.bl-concentric`).
      e.classList.toggle('bl-concentric', r === 'concentric');
      if (r === 'concentric') {
        recordCorners(e, 'concentric');
        drawConcentric(e);
        return clip;
      }
      // `.infinite` is a view's `INFINITE_RADIUS` (Tailwind's `rounded-full`), as on the React path.
      if (r === 'infinite') {
        recordCorners(e, 9999);
        return { 'border-radius': 'calc(infinity * 1px)', ...clip };
      }
      const t = cornerValue(r);
      recordCorners(e, typeof t === 'number' ? t : undefined);
      return { 'border-radius': t === undefined ? String(r) : px(t), ...clip };
    });
    // The first `.corner` keeps its own (a token, `.concentric`, `.infinite`) until a later one names a side: then every corner is drawn corner by corner.
    CORNER_LAYERS.set(e, []);
    const first = { side: 'all', radius: 0 };
    CORNER_LAYERS.get(e)!.push(first);
    bind(v, (r) => {
      first.radius = cornerPx(r);
    });
    return e;
  }
  const layers = CORNER_LAYERS.get(e) ?? [];
  CORNER_LAYERS.set(e, layers);
  const layer = { side: 'all', radius: 0 };
  layers.push(layer);
  bind(v, (r) => {
    layer.radius = cornerPx(r);
    drawCornerLayers(e);
  });
  if (side !== undefined)
    bind(side, (s) => {
      layer.side = s ?? 'all';
      drawCornerLayers(e);
    });
  return e;
}

export const BORDER_EDGES: Record<string, readonly string[]> = {
  all: ['top', 'right', 'bottom', 'left'],
  top: ['top'],
  bottom: ['bottom'],
  leading: ['inline-start'],
  trailing: ['inline-end'],
  horizontal: ['top', 'bottom'],
  vertical: ['inline-start', 'inline-end'],
};

/** `.border(.border)`, `.border(.border, .thin, .top)`. */
export function m$border(
  node: Node,
  c: Value<string> = 'border',
  w: Value<string | number> = 'thin',
  edge: Value<string> = 'all',
): BloomElement {
  const e = element(node);
  e.$painted = true;
  bindStyle(e, $rAll(c, w, edge), ([cv, wv, ev]) => {
    const raw = typeof wv === 'number' ? wv : tokens.borderWidth[wv];
    const width = raw === 'hairline' || raw === undefined ? '0.5px' : px(raw);
    const sides = BORDER_EDGES[ev] ?? ALL;
    recordEdges(e, 'border', sides, width);
    return Object.fromEntries(sides.map((s) => [`border-${s}`, `${width} solid ${color(cv)}`]));
  });
  return e;
}

/**
 * `.borderStyle(.dashed)`: the line of the view's `.border` (React Native's `borderStyle`): `dashed`, `dotted` or `solid` (the
 * default). An attribute the stylesheet reads (`nodes.css`), so it holds over the border's own colour and width as they change.
 */
export function m$borderStyle(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bind(v, (line) => {
    if (line === 'dashed' || line === 'dotted') e.setAttribute('data-bl-border-style', line);
    else e.removeAttribute('data-bl-border-style');
  });
  return e;
}

/**
 * `.transition(.reveal)`: how the view comes and goes as an item of an id'd list (`ForEach`, a DataTable's rows): the list plays it when it
 * brings the item in or takes it out (`$each`, `core.ts`), never on its first draw; the motion is CSS (`transition.ts`, `nodes.css`).
 */
export function m$transition(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bind(v, (name) => {
    for (const known of Object.keys(TRANSITIONS))
      e.classList.toggle(`bl-transition-${known}`, known === name);
    itemPresence(e, TRANSITIONS[name] ?? null);
  });
  return e;
}

/**
 * `.ring(.primary, .thick)`: a ring around the box, a box shadow with no blur and no offset (the kit's focus ring is
 * `0 0 0 2px`): it takes no room, and it is what `.when(.focused) { v in v.ring(…) }` records.
 */
export function m$ring(
  node: Node,
  c: Value<string> = 'primary',
  w: Value<string | number> = 'thick',
): BloomElement {
  const e = element(node);
  bindStyle(e, $rAll(c, w, undefined), ([cv, wv]) => {
    const raw = typeof wv === 'number' ? wv : tokens.borderWidth[wv];
    const width = raw === 'hairline' || raw === undefined ? '0.5px' : px(raw);
    return { 'box-shadow': `0 0 0 ${width} ${color(cv)}` };
  });
  return e;
}

/** Several values as one getter (bound once), or as they are when none is a getter. */
function $rAll<A, B, C>(a: Value<A>, b: Value<B>, c: Value<C>): Value<[A, B, C]> {
  const g = () => [$v(a), $v(b), $v(c)] as [A, B, C];
  if (typeof a === 'function' || typeof b === 'function' || typeof c === 'function') {
    (g as { $r?: true }).$r = true;
    return g as Value<[A, B, C]>;
  }
  return g();
}

/**
 * `.rotation(.quarter)`, `.rotation(angle)` (degrees computed as the view renders), what
 * `.rotationEffect(.degrees(a))` lowers to: the box turned clockwise, its layout the unturned
 * one's, as React Native's `rotate` transform and SwiftUI's `rotationEffect` keep it. CSS's own
 * `rotate`, so the runtime's `transform`s (a switch's thumb, a menu's motion) compose with it.
 */
export function m$rotation(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (r) => {
    const degrees = typeof r === 'number' ? r : Number(tokens.rotation[r] ?? r);
    return { rotate: `${Number.isFinite(degrees) ? degrees : 0}deg` };
  });
  return e;
}

/**
 * `.scale(.swell)`, `.scale(.pressed)`, `.scale(factor)`: the view drawn that many times its size about its anchor (`.anchor`, the
 * centre by default), its layout the unscaled one's, as SwiftUI's `scaleEffect` and Compose's `Modifier.scale` keep it: what it
 * draws past its box (a blur's fade enlarged out of the page) is clipped by whoever clips it. CSS's own `scale`, so it composes
 * with `.rotation` and the runtime's `transform`s, and plays under `.animation`.
 */
export function m$scale(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (s) => {
    const factor = typeof s === 'number' ? s : Number(tokens.scale[s] ?? s);
    return { scale: String(Number.isFinite(factor) ? factor : 1) };
  });
  return e;
}

// ---- motion ------------------------------------------------------------------------------

/**
 * `.animation(motion)` is a scope in CSS custom properties, which inherit as a scope does: the motion's length and curve
 * (`--bl-motion-duration`, `--bl-motion-easing`, from `tokens.motion`: a cubic-bezier, or a spring as its closed form
 * sampled into `linear()`, the numbers native plays) are set on the view and read by it and by every
 * `.animatesColors()` view inside. `--bl-motion-on` is the scope's gate (`.animation(motion, value:)` opens it for the
 * length of the motion each time the value changes) and `--bl-motion-delay` the view's own wait (`.delay()`).
 * The rules that play them are `nodes.css`'s `.bl-animated` and `.bl-animates-colors`: browser transitions, which run
 * on the compositor for the box's own properties (opacity and transforms), and are none under
 * `prefers-reduced-motion`. An `Animation`'s wait is `--bl-motion-wait`, inherited with its length and curve (`timing.ts`).
 */

/** A duration token (`fast`, `250`) in milliseconds. */
function milliseconds(token: string | number): number {
  const known = tokens.duration[token as string];
  return Number(known ?? token) || 0;
}

/**
 * `.animation(motion, value)`: changes to the view's opacity, offset, scale, rotation (a turn in depth too) and corners play with `motion` (a token:
 * `fade`, `dismiss`, the spring `select`…, or the standard library's `Animation`: `.timingCurve(…)`, `.linear(duration:)`,
 * `.easeIn(duration:)`, `.delay(_:)`) as browser transitions; so do the colour changes of the `.animatesColors()` views
 * inside it. With a `value`, only a change of that value plays them (the view's other changes are at once), and a change
 * of it that resizes the view plays its size too (`timing.ts`).
 * Not drawn yet: what `.animation` also scopes natively (a matched geometry, `.transition`, `.keyframes`, `.phases`).
 */
export function m$animation(
  node: Node,
  motion: Value<string | AnimationValue>,
  value?: Value<unknown>,
): BloomElement {
  const e = element(node);
  e.classList.add('bl-animated');
  animate(e, motion, value);
  return e;
}

let stillOnThemeSwitch = false;

/**
 * A theme switch (the system's scheme, the page's `.dark`, a `.colorScope`) changes colours at once, not with an
 * `.animatesColors()` view's motion: for the frame that draws the switch the transitions are none
 * (`data-bl-theme-switching` on the page). Watched once, by the first view that animates its colours.
 */
function watchThemeSwitch(): void {
  const document = globalThis.document;
  if (stillOnThemeSwitch || document === undefined || typeof MutationObserver === 'undefined')
    return;
  stillOnThemeSwitch = true;
  const root = document.documentElement;
  const hold = () => {
    root.setAttribute('data-bl-theme-switching', '');
    // The switch is drawn by the next frame: the transitions come back after it.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.removeAttribute('data-bl-theme-switching')),
    );
  };
  new MutationObserver(hold).observe(root, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-bloom-scheme', 'data-bloom-scope'],
  });
  new MutationObserver(hold).observe(root, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-bloom-scheme', 'data-bloom-scope'],
  });
  globalThis.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', hold);
}

/**
 * `.animatesColors()`: the view's colour changes (its fill, border, outline and text colour: a hover wash, Tailwind's
 * `transition-colors`) play with the `.animation()` in scope, its own or one above it; with none they are at once, and
 * a theme switch is at once too.
 */
export function m$animatesColors(node: Node): BloomElement {
  const e = element(node);
  e.classList.add('bl-animates-colors');
  watchThemeSwitch();
  return e;
}

/** `.delay(.fast)`: what the view plays (its `.animation()`'s changes) waits that long before it starts. */
export function m$delay(node: Node, value: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, value, (token) => ({ '--bl-motion-delay': `${milliseconds(token)}ms` }));
  return e;
}

/** `.anchor(.topLeading)` (`.rotationEffect(_, anchor:)`): the point the view turns about. */
export function m$anchor(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (a) => ({ 'transform-origin': String(tokens.anchor[a] ?? a) }));
  return e;
}

export function m$opacity(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (o) => ({
    opacity: String(typeof o === 'number' ? o : (tokens.opacity[o] ?? o)),
  }));
  return e;
}

/**
 * `.sticky(edge)`: held at its scroll container's edge (the top by default) once scrolled to it, in
 * its parent's flow until then: the web's `position: sticky` at 0, as the React path draws it. Held at the chrome's foot
 * (`--bl-chrome-top`: the frame's gap and the toolbar's own height, `nodes.css`), so a row pinned in a screen with a
 * top toolbar sits right under it, and at the panel's own edge (`--bl-frame-top`, the room it keeps from the window) where the
 * screen has no toolbar: it sits where it is before it is held and does not move when it is. The bottom edge is the frame's.
 * The toolbar docks with a row the LIST pins (`.stickyIndices`, `list.ts`), whose mark can sit in the flow before it; a view pinned with `.sticky` holds itself and no more.
 */
export function m$sticky(node: Node, edge: Value<string | null | undefined> = 'top'): BloomElement {
  const e = element(node);
  // A node that holds itself in place (a shell's panel) takes it.
  if (ownCall(e.$control ?? e, 'sticky', [edge])) return e;
  // The stylesheet holds it (`[data-sticky]`, `nodes.css`): the same rule as a row the list pins. Another edge is held at the scroller's own edge.
  bindStyle(e, edge, (v) =>
    v === 'top' || v === 'bottom' || v == null ? {} : { position: 'sticky', [v]: '0' },
  );
  effect(() => {
    const value = $v(edge) ?? 'top';
    if (value === 'top' || value === 'bottom') e.setAttribute('data-sticky', value);
    else e.removeAttribute('data-sticky');
    if (value === 'top') onCleanup(holdTallFoot(e));
    onCleanup(() => e.removeAttribute('data-sticky'));
  });
  return e;
}

/** The scroller a sticky view is held in: its nearest ancestor that scrolls vertically, else the window. */
function stickyRoom(e: HTMLElement): number {
  for (let p = e.parentElement; p; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if (
      (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') &&
      p !== document.body
    )
      return p.clientHeight;
  }
  return globalThis.innerHeight ?? 0;
}

/**
 * A view held at the top that is taller than the room under its edge (a shell's side column longer than the window) would hide
 * its foot for good. It is held so its foot shows instead: its top at the edge, lifted by what it overflows (the old kit's sticky
 * aside: `top: min(gutter, viewportHeight - asideHeight - gutter)`), followed as it and the window change size. A view that fits
 * keeps the stylesheet's edge. Answers the cleanup.
 */
function holdTallFoot(e: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const place = () => {
    const style = getComputedStyle(e);
    const edgeTop =
      parseFloat(
        style.getPropertyValue('--bl-chrome-top') ||
          style.getPropertyValue('--bl-frame-top') ||
          '0',
      ) || 0;
    const lift = Math.min(0, stickyRoom(e) - edgeTop - e.offsetHeight);
    if (lift < 0) e.style.top = `calc(var(--bl-chrome-top, var(--bl-frame-top, 0px)) + ${lift}px)`;
    else e.style.removeProperty('top');
  };
  const observer = new ResizeObserver(place);
  observer.observe(e);
  globalThis.addEventListener?.('resize', place);
  return () => {
    observer.disconnect();
    globalThis.removeEventListener?.('resize', place);
    e.style.removeProperty('top');
  };
}

/**
 * `.zIndex(.floating)`: its stacking level among its siblings, a level of Bloom's `Z_INDEX`, a
 * number, or `auto`.
 */
export function m$zIndex(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (z) => ({
    'z-index': String(typeof z === 'number' ? z : (tokens.zIndex[z] ?? z)),
  }));
  return e;
}

export function m$glassID(node: Node, id: Value<string>, namespace: Value<object>): BloomElement {
  const e = element(node);
  if (!ownCall(e, 'glassID', [id, namespace])) registerGlassSource(e, { id, namespace });
  return e;
}

/**
 * `.matchedGeometry(id, in: scope)`: the view of `id` a matched sheet unfolds (`glass-presentation.ts`): in the control, where it
 * leaves from (a tray tile's picture); in a clear sheet that shares the id, what grows alone from there (a story's card).
 */
export function m$matchedGeometry(
  node: Node,
  id: Value<string>,
  namespace: Value<object>,
): BloomElement {
  const e = element(node);
  registerMatchedGeometry(e, { id, namespace });
  return e;
}

/**
 * `.sharedElement(id)`: the view is the same thing on two screens (`shared-element.ts`): as the stack changes screen it moves from where
 * the view of `id` was on the screen that left to where it is on the one that comes, its box, corner and clip on one curve.
 */
export function m$sharedElement(node: Node, id: Value<string>): BloomElement {
  const e = element(node);
  registerSharedElement(e, id);
  return e;
}

export function m$glassTransition(node: Node, transition: Value<string>): BloomElement {
  const e = element(node);
  ownCall(e, 'glassTransition', [transition]);
  return e;
}

/**
 * `.aliaLight(.xl, paused)`: Alia's light, part of the surface it lights (`alia-light.ts`): the radius of its outline (none:
 * the radius the view draws itself with), and whether it rests. A control that holds its surface inside (a `Composer`,
 * whose card is the surface) lights that surface itself (`$own.aliaLight`).
 */
export function m$aliaLight(
  node: Node,
  corner?: Value<string | number | undefined>,
  paused: Value<boolean> = false,
): BloomElement {
  const e = element(node);
  // `.aliaLight(on ? .full : none)`: a corner written as `none` draws no light (an omitted one is the view's own).
  if (arguments.length > 1 && corner === undefined) return e;
  const outline = (arguments.length > 1 ? corner : 'own') as Value<string | number | undefined>;
  if (ownCall(e, 'aliaLight', [outline, paused])) return e;
  mountAliaLight(e, outline, paused);
  return e;
}

/** `.glass()`: a capsule of Bloom's glass (`glass.ts`: clear, its rim bending what is behind it), a step of the paint ladder. */
export function m$glass(node: Node): BloomElement {
  const e = element(node);
  e.$painted = true;
  e.classList.add('bl-surface', 'bl-capsule');
  glass(e);
  return e;
}

/**
 * `.blur()`: the view floats over the content as an island, Bloom's blur material. `.blur(radius)`: the view's own pixels blurred by a Gaussian of
 * that radius in points, as Compose's `Modifier.blur` and SwiftUI's `.blur(radius:)` draw it (a photo's blurred bands beside a reel); 0 draws it sharp.
 */
export function m$blur(node: Node, radius?: Value<number>): BloomElement {
  const e = element(node);
  if (radius === undefined) {
    e.$painted = true;
    e.classList.add('bl-surface', 'bl-capsule');
    glass(e);
    return e;
  }
  bindStyle(e, radius, (r) => ({
    filter: Number.isFinite(r) && r > 0 ? `blur(${r}px)` : undefined,
  }));
  return e;
}

export function m$hidden(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  // `hidden` alone would lose to a stack's own `display: flex`: the class is `nodes.css`'s `.bl-hidden`, which a
  // `.when(.lg) { v in v.hidden(false) }` variant (a later rule of the same weight) can show again.
  bind(v, (h) => {
    e.hidden = !!h;
    e.classList.toggle('bl-hidden', !!h);
  });
  return e;
}

// ---- type --------------------------------------------------------------------------

/**
 * The faces `.font(…)` names (the spec's `fontFamily`), each Bloom's root token: code's monospace, or the system's; the
 * handwritten one (`--bloom-font-hand`, declared on a page whose bundle names `'hand'`).
 */
const FONT_FACES: Record<string, string> = {
  mono: 'var(--bloom-font-mono)',
  'system-mono': 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  display: 'var(--bloom-font-display)',
  hand: 'var(--bloom-font-hand)',
};

/**
 * `.font(.md)` (a size), `.font("14")`, or a semantic type ramp such as `.font(.body)`.
 * A size applies here and flows to a text inside it
 * (`--bl-text-size`, which `.bl-text` reads): a stack's size reaches its texts, as the React
 * path's environment hands it down, and a text's own wins.
 */
export function m$font(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  const field = e.classList.contains('bl-tf');
  bindStyle(e, v, (f) => {
    // A face (the spec's `fontFamily`: `.font(.mono)`): the text's face, its size and its step left as they are.
    const face = typeof f === 'string' ? FONT_FACES[f] : undefined;
    if (face !== undefined) return { '--bl-text-face': face };
    const t =
      typeof f === 'number'
        ? f
        : (tokens.fontSize[f] ?? (/^\d+(\.\d+)?$/.test(f) ? Number(f) : undefined));
    if (typeof f === 'string' && tokens.fontRoles.has(f)) e.dataset.blFont = f;
    else delete e.dataset.blFont;
    const size = t === undefined ? undefined : px(t);
    // A text field's words typed take the size over its own (the size rules read `--bl-tf-text-size`, paint.ts): a size on the
    // font's natural line, a ramp step at its own size and line.
    if (field) {
      const role = typeof f === 'string' && tokens.fontRoles.has(f);
      return {
        'font-size': size,
        '--bl-text-size': size,
        '--bl-tf-text-size': size ?? (role ? 'var(--bl-ramp-size)' : undefined),
        '--bl-tf-text-leading':
          size !== undefined ? 'normal' : role ? 'var(--bl-ramp-leading)' : undefined,
      };
    }
    return { 'font-size': size, '--bl-text-size': size };
  });
  return e;
}

/** Tailwind-style tracking tokens are fractions of the current font size. */
/** `.tracking(.wide)`: an em token of the text's size; `.tracking(0.5)`: points, in px (SwiftUI's `.tracking(_:)`). */
export function m$tracking(node: Node, value: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, value, (name) => {
    const ratio = typeof name === 'number' ? undefined : tokens.tracking[name];
    const tracking =
      typeof name === 'number'
        ? Number.isFinite(name)
          ? `${name}px`
          : undefined
        : ratio === undefined
          ? undefined
          : `${ratio}em`;
    return { 'letter-spacing': tracking, '--bl-text-tracking': tracking };
  });
  return e;
}

export function m$textCase(node: Node, value: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, value, (textCase) => ({ 'text-transform': textCase }));
  return e;
}

export function m$weight(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (w) => {
    e.dataset.blWeight = w;
    const weight = String(tokens.weight[w] ?? w);
    return { 'font-weight': weight, '--bl-text-weight': weight };
  });
  return e;
}

/** `.leading(.snug)` (a ratio), `.leading("20px")`: its own, and its texts' (`--bl-text-leading`). */
export function m$leading(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (l) => {
    const leading = String(typeof l === 'number' ? `${l}px` : (tokens.leading[l] ?? l));
    return { 'line-height': leading, '--bl-text-leading': leading };
  });
  return e;
}

/** Alignment is logical for start/end so it follows the writing direction. */
export function m$textAlign(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  // A text field or editor lines up the words typed in it (`--bl-tf-align`, which its input reads over the form control's own
  // start); centred or at the end, they sit between equal insets (`data-bl-tf-align`, nodes.css).
  const field = e.classList.contains('bl-tf');
  bindStyle(e, v, (align) => {
    if (!field) return { 'text-align': align };
    if (align) e.dataset.blTfAlign = align;
    else delete e.dataset.blTfAlign;
    return { 'text-align': align, '--bl-tf-align': align };
  });
  return e;
}

/** Keep a timer or a counter stable as digits change in a proportional face. */
export function m$monospacedDigit(node: Node): BloomElement {
  const e = element(node);
  e.style.fontVariantNumeric = 'tabular-nums';
  return e;
}

/**
 * `.wordBreak(.all)`: a line may break between any two letters (`word-break: break-all`: a hash, a key, a token, kept to its column);
 * `.wordBreak(.words)`: only inside a word too long for its line (`overflow-wrap: break-word`).
 */
export function m$wordBreak(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(
    e,
    v,
    (mode): Css =>
      mode === 'all'
        ? { 'word-break': 'break-all' }
        : mode === 'words'
          ? { 'overflow-wrap': 'break-word' }
          : {},
  );
  return e;
}

/**
 * `.textBoxTrim(.cap)`: the text's box from its capitals' top to its alphabetic baseline (`text-box: trim-both cap alphabetic`), so
 * the padding round a one-line label (a badge, a pill) spaces its glyphs evenly; a browser without `text-box` keeps the line's box.
 */
export function m$textBoxTrim(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(
    e,
    v,
    (edge): Css => (edge === 'cap' ? { 'text-box': 'trim-both cap alphabetic' } : {}),
  );
  return e;
}

interface TextLimit {
  lines?: number;
  cut?: string;
  restore?: () => void;
  last?: Css;
}
const textLimits = new WeakMap<HTMLElement, TextLimit>();

function limitText(e: BloomElement, change: TextLimit): void {
  const state = textLimits.get(e) ?? {};
  textLimits.set(e, state);
  Object.assign(state, change);
  const { lines, cut } = state;
  if (lines == null) return;
  state.restore?.();
  state.restore = undefined;
  if (state.last) {
    for (const key of Object.keys(state.last)) e.style.removeProperty(key);
  }

  // As wide as its column at most, and free to shrink inside a flex row.
  const css: Css = { overflow: 'hidden', 'max-width': '100%', 'min-width': '0' };
  if (lines === 1) {
    const split = cut === 'middle' || cut === 'head';
    css.display = split ? 'flex' : 'block';
    css['white-space'] = 'nowrap';
    css['text-overflow'] = cut === 'clip' ? 'clip' : 'ellipsis';
    if (split) state.restore = splitLine(e, cut === 'middle');
  } else if (cut === 'clip') {
    // A line clamp always adds its own ellipsis. Use the actual line height instead.
    css.display = 'block';
    css['max-block-size'] = `${lines}lh`;
  } else {
    css.display = '-webkit-box';
    css['-webkit-box-orient'] = 'vertical';
    css['-webkit-line-clamp'] = String(lines);
  }
  state.last = css;
  style(e, css);
  styleChanged(e);
}

/** `.lines(n)`: at most `n` lines, the last one ellipsized by default. */
export function m$lines(node: Node, v: Value<number>): BloomElement {
  const e = element(node);
  if (!ownCall(e.$control ?? e, 'lines', [v])) bind(v, (lines) => limitText(e, { lines }));
  return e;
}

export function m$truncation(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bind(v, (cut) => limitText(e, { cut }));
  return e;
}

// ---- text: its line and its slant ---------------------------------------------------

/** The lines a text carries (`underline`, `line-through`): `.underline().strikethrough()` draws both. */
const DECORATIONS = new WeakMap<HTMLElement, Set<string>>();

function decorate(node: Node, line: 'underline' | 'line-through'): BloomElement {
  const e = element(node);
  const lines = DECORATIONS.get(e) ?? new Set<string>();
  lines.add(line);
  DECORATIONS.set(e, lines);
  e.style.textDecorationLine = [...lines].join(' ');
  return e;
}

/** `.underline()`: the text's own line (a link's), as the spans of an inline text carry it. */
export function m$underline(node: Node): BloomElement {
  return decorate(node, 'underline');
}

/** `.strikethrough()`: a line through the text. */
export function m$strikethrough(node: Node): BloomElement {
  return decorate(node, 'line-through');
}

/** `.italic()`: the text slanted (an inline run of a post's text). */
export function m$italic(node: Node): BloomElement {
  const e = element(node);
  e.style.fontStyle = 'italic';
  return e;
}

/**
 * `.textShadow("0 1px 3px rgb(0 0 0 / 0.8)")`: the text's own shadow, each token its exact CSS `text-shadow`
 * (the captions apps write over video).
 */
export function m$textShadow(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  // A text editor's words take it (`--bl-tf-shadow`): a form control draws none of its own by default.
  const field = e.classList.contains('bl-tf');
  bindStyle(e, v, (shadow) =>
    field ? { 'text-shadow': shadow, '--bl-tf-shadow': shadow } : { 'text-shadow': shadow },
  );
  return e;
}

// ---- layout: a wrapping stack's gaps, a pinned view ----------------------------------

/** `.horizontalSpacing(.lg)`: the gap between the items of a line, a wrapping stack's (`.spacing` is both gaps). */
export function m$horizontalSpacing(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (s) => ({ 'column-gap': space(s) }));
  return e;
}

/** `.verticalSpacing(.xs)`: the gap between the lines of a wrapping stack. */
export function m$verticalSpacing(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (s) => ({ 'row-gap': space(s) }));
  return e;
}

/** A distance from an edge: a space token, a number of points, either negative (`-sm` pulls it past the edge). */
export function distance(v: string | number | null | undefined): string | undefined {
  if (typeof v === 'string' && v.startsWith('-') && tokens.space[v.slice(1)] !== undefined) {
    const t = space(v.slice(1));
    return t === undefined ? undefined : `calc(${t} * -1)`;
  }
  return space(v);
}

export const PINNED: Record<string, readonly string[]> = {
  top: ['top'],
  bottom: ['bottom'],
  leading: ['inset-inline-start'],
  trailing: ['inset-inline-end'],
  left: ['left'],
  right: ['right'],
  horizontal: ['inset-inline-start', 'inset-inline-end'],
  vertical: ['top', 'bottom'],
};

/**
 * `.position({ top: .none, leading: .none })`: pinned to its parent's edges, out of the flow, as React
 * Native lays out an absolute view. A stack is positioned (`.bl-v`), so its pinned children are measured from
 * it; `leading`/`trailing` follow the writing direction, `left`/`right` do not, `horizontal` and `vertical` are
 * both sides of the axis, and a named side wins over its axis.
 */
export function m$position(
  node: Node,
  edges: Value<Record<string, string | number>>,
): BloomElement {
  const e = element(node);
  bindStyle(e, edges, (pins) => {
    const css: Css = { position: 'absolute' };
    for (const key of [
      'horizontal',
      'vertical',
      'leading',
      'trailing',
      'left',
      'right',
      'top',
      'bottom',
    ]) {
      const at = pins[key];
      if (at === undefined) continue;
      for (const side of PINNED[key]!) css[side] = distance(at);
    }
    return css;
  });
  return e;
}

interface ScrollLinked {
  readonly over: { readonly lowerBound: number; readonly upperBound: number };
  readonly scale?: number;
  readonly x?: number;
  readonly y?: number;
  readonly opacity?: string | number;
  readonly anchor?: string;
}

/**
 * `.scrollLinked(over: 0...120, scale: 0.45, y: 16)`: the view's transform and opacity as the nearest enclosing
 * scroll moves its offset through `over`, each value the one at the range's end, linear from the identity at its
 * start and clamped outside it. A CSS scroll-driven animation (`animation-timeline: scroll(nearest)`), so the
 * browser runs it off the main thread and nothing here reads a scroll position; where the browser has none
 * the view stays at the identity. The rule is `nodes.css`'s (`.bl-linked`).
 */
export function m$scrollLinked(node: Node, spec: Value<ScrollLinked>): BloomElement {
  const e = element(node);
  e.classList.add('bl-linked');
  bind(spec, (s) => {
    const set = (name: string, value: string | undefined) =>
      value === undefined
        ? e.style.removeProperty(`--bl-linked-${name}`)
        : e.style.setProperty(`--bl-linked-${name}`, value);
    set('from', `${s.over.lowerBound}px`);
    set('to', `${s.over.upperBound}px`);
    set('x', s.x === undefined ? undefined : `${s.x}px`);
    set('y', s.y === undefined ? undefined : `${s.y}px`);
    set('scale', s.scale === undefined ? undefined : String(s.scale));
    set(
      'opacity',
      s.opacity === undefined ? undefined : String(tokens.opacity[s.opacity] ?? s.opacity),
    );
    set('origin', s.anchor === undefined ? undefined : String(tokens.anchor[s.anchor] ?? s.anchor));
  });
  return e;
}

/** `.cursor(.pointer)`: the pointer over the view, one of the spec's names (CSS's own). */
export function m$cursor(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (cursor) => ({ cursor: String(cursor) }));
  return e;
}

/**
 * `.pressFade("70")`: the view's own press shows at that opacity while it is pressed (React Native's
 * `TouchableOpacity`; its 0.2 without a value), then fades back. The rule is `nodes.css`'s (`.bl-fade`).
 */
export function m$pressFade(node: Node, v?: Value<string | number>): BloomElement {
  const e = element(node);
  e.classList.add('bl-fade');
  if (v !== undefined)
    bind(v, (o) => e.style.setProperty('--bl-fade', String(tokens.opacity[o] ?? o)));
  return e;
}

/**
 * `.interactionStates()` (true): the view is a surface that takes the shared hover and press layer (`nodes.css`, `.bl-states`,
 * `docs/interaction-states.mdx`), a custom row's opt-in (a widget's person, a sidebar row); a view with only `.onPress` takes none.
 * `.interactionStates(false)`: the view takes none even where its role gives one (a list row that is a media tile previewing itself
 * under the pointer). The keyboard's focus ring stays either way.
 */
export function m$interactionStates(node: Node, on: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(on, (o) => {
    e.classList.toggle('bl-states', o === true);
    e.classList.toggle('bl-no-states', o === false);
  });
  return e;
}

/**
 * `.mediaCardHover()`: the view is a media card (a video's or a clip's in a list of them): under a mouse a soft fill in the theme's
 * `muted` behind the whole card, bleeding past its box on every side so nothing in it moves, its corner the card's plus the bleed
 * (`nodes.css`, `.bl-media-card`; `docs/interaction-states.mdx`). `false` takes it away.
 */
export function m$mediaCardHover(node: Node, on: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(on, (o) => e.classList.toggle('bl-media-card', o !== false));
  return e;
}

/**
 * `.inverted()`: the theme's text colour as the fill and its background as the label, a high-contrast action
 * (Bloom's `inverted`: a signed-out banner's "Create account"). The paint is `nodes.css`'s (`.bl-inverted`).
 */
export function m$inverted(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(v, (on) => e.classList.toggle('bl-inverted', !!on));
  return e;
}

/**
 * `.onTap { point in … }`: a single tap on the view, given where it went down, from the view's top left corner (`point.x`,
 * `point.y`, px): a live screenshot whose taps are clicks at the same point, a map, a canvas. The pointer's `click` only: one the
 * keyboard or a screen reader makes (`detail` 0) has no point and is not a tap, so the view is not made a button (an action is
 * `.onPress`). A tap on a control inside the view is the control's (`inner-press.ts`).
 */
export function m$onTap(
  node: Node,
  action: Value<((point: readonly [x: number, y: number]) => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  e.addEventListener('click', (event) => {
    if (event.detail === 0 || e.getAttribute('aria-disabled') === 'true') return;
    if (innerControl(event, e)) return;
    const run = $v(action);
    if (!run) return;
    const box = e.getBoundingClientRect();
    void run([event.clientX - box.left, event.clientY - box.top]);
  });
  return e;
}

/**
 * `.onDoubleTap { }`: a second tap within the platform's double-tap window. With a `.onPress` on the same view
 * the two are one gesture: its tap waits out the window (as React Native's deferred single tap does) and runs when
 * no second one came; a double tap alone runs at once. Bloom counts the taps on its own window, never the browser's
 * (`click`'s `detail` follows the system's double-click time, longer than the window, and a phone's browser may not
 * count taps at all), so a second tap is the double tap exactly while the single one waits, and never both. A click
 * the keyboard or a screen reader makes (`detail` 0) is the press at once: a key has no double tap. The second press
 * of a double click selects no text. `.onDoubleTap { point in … }` is given where the second tap was, from the view's
 * top leading corner (`point.x`, `point.y`, px): a heart drawn where a reel was liked.
 */
export function m$onDoubleTap(
  node: Node,
  action: Value<((point: readonly [x: number, y: number]) => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  markPressable(e);
  /** The window a first tap opened: a tap while it is open is the second. */
  let timer: ReturnType<typeof setTimeout> | undefined;
  let replaying = false;
  e.addEventListener(
    'click',
    (event) => {
      if (replaying || e.getAttribute('aria-disabled') === 'true') return;
      // A tap on a control inside the view is the control's, at once: no double tap of the view, no wait (`inner-press.ts`).
      if (innerControl(event, e)) return;
      if (event.detail === 0) return;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        event.stopImmediatePropagation();
        const run = $v(action);
        if (run) {
          const box = e.getBoundingClientRect();
          void run([event.clientX - box.left, event.clientY - box.top]);
        }
        return;
      }
      // The first tap opens the window. A view with a press holds it until the window closes with no second tap;
      // one with none has nothing to hold.
      const press = e.$press === true;
      if (press) event.stopImmediatePropagation();
      timer = setTimeout(() => {
        timer = undefined;
        if (!press) return;
        replaying = true;
        try {
          clickSelf(e);
        } finally {
          replaying = false;
        }
      }, DOUBLE_TAP_WINDOW);
    },
    { capture: true },
  );
  e.addEventListener('mousedown', (event) => {
    if (timer !== undefined && event.detail >= 2) event.preventDefault();
  });
  onCleanup(() => clearTimeout(timer));
  return e;
}

/** The window two taps are one double tap in, in ms (Android's `ViewConfiguration.getDoubleTapTimeout`). */
const DOUBLE_TAP_WINDOW = 300;

// ---- interaction and accessibility --------------------------------------------------

const FOCUSABLE = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA']);

/** What each view's `.onPress` runs, for the link around it (`m$link`) to run when the keyboard follows the link. */
const pressRuns = new WeakMap<HTMLElement, () => void>();

/** The views whose `.onPress` made them focusable (tab stop, role): the link that later wraps one is the tab stop. */
const pressFocus = new WeakMap<HTMLElement, { role: boolean }>();

/** A click the browser keeps for itself: another button (a middle click), or a key held (a new tab, a window, a download). */
function isModifiedClick(event: MouseEvent): boolean {
  return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

/** The link this view is the content of (`m$link`), while it has an address. */
function linkAround(e: HTMLElement): HTMLAnchorElement | null {
  // A link button is its own anchor (`LinkButton`).
  if (e instanceof HTMLAnchorElement && e.classList.contains('bl-button') && e.hasAttribute('href'))
    return e;
  const parent = e.parentElement;
  return parent instanceof HTMLAnchorElement &&
    parent.classList.contains('bl-link') &&
    parent.hasAttribute('href')
    ? parent
    : null;
}

/**
 * `.onPress { … }`: a click, and Enter or Space where the element is not a native control. On a view that is also a
 * link (`.link(href)`) a plain click runs it in place of the link's opening, and a click the browser keeps for itself
 * (a middle click, a held modifier key) is the link's (Expo Router's `<Link asChild>`).
 */
export function m$onPress(node: Node, action: (() => unknown) | null | undefined): BloomElement {
  const e = element(node);
  if (ownCall(e, 'onPress', [action]) || !action) return e;
  ownCall(e, 'didAddPress', []);
  e.$press = true;
  markPressable(e);
  // A handler that reads state is a getter of it (`$r(() => navigate("/p/[id]", { id }))`):
  // the press runs the handler it gives now.
  const press = () => {
    const run = isGetter(action) ? (action() as (() => unknown) | null | undefined) : action;
    if (run) void run();
  };
  pressRuns.set(e, press);
  e.addEventListener('click', (event) => {
    // Disabled or busy (`.loading`), the view takes the press and runs nothing; a pressable around it does not run either.
    if (e.getAttribute('aria-disabled') === 'true' || e.classList.contains('bl-loading')) {
      event.preventDefault();
      return;
    }
    const link = linkAround(e);
    // The innermost pressable takes the press, as a native nested press does (`inner-press.ts`): a click on a control in the
    // view's content (a ⋯ menu's trigger, a Follow button, a link) is that control's, and neither the view's press nor its link runs.
    // A link inside the view opens; any other control keeps the view's own link shut.
    if (yieldToInner(event, e)) return;
    if (link) {
      if (isModifiedClick(event)) return;
      event.preventDefault();
    } else if (e.parentElement?.closest('a[href]')) {
      // A link around the pressable (a row's own) is not followed either: the press is this view's.
      event.preventDefault();
    }
    event.stopPropagation();
    press();
  });
  if (!FOCUSABLE.has(e.tagName)) {
    e.tabIndex = 0;
    e.classList.add('bl-pressable');
    pressFocus.set(e, { role: !e.hasAttribute('role') });
    if (!e.hasAttribute('role')) e.setAttribute('role', 'button');
    e.addEventListener('keydown', (event) => {
      if (event.target !== e) return;
      if (event.key === 'Enter' || (event.key === ' ' && e.getAttribute('role') !== 'link')) {
        event.preventDefault();
        clickSelf(e);
      }
    });
  }
  return e;
}

/**
 * A click the view makes itself (its held tap let through, Enter on it): `click()` on an HTML element, the event itself on one that has
 * no `click()` (an `SVGIcon`, Home's mark), where `click()` threw and the press never ran.
 */
function clickSelf(e: Element): void {
  if (e instanceof HTMLElement) e.click();
  else e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

/**
 * `.keyboardShortcut("k", .command, .textFields)`: a physical key that presses the view (`shortcuts.ts`); with a closure
 * (`.keyboardShortcut("j") { … }`) it runs that. Its own function, so a page that never declares a shortcut carries none of the engine.
 */
export function m$keyboardShortcut(
  node: Node,
  key: Value<string>,
  ...rest: readonly (Value<string> | (() => unknown))[]
): BloomElement {
  const e = element(node);
  // The flags are tokens (strings, or getters of them); a closure, when there is one, is last.
  const last = rest[rest.length - 1];
  const run =
    typeof last === 'function' && !isGetter(last as Value<string>)
      ? (last as () => unknown)
      : undefined;
  const flags = (run ? rest.slice(0, -1) : rest) as readonly Value<string>[];
  keyboardShortcut(e.$control ?? e, key, flags, run);
  return e;
}

// The document's head, set by the view while it is drawn (`document-head.ts`): the modifiers only claim, the view is as it was.

/** `.documentTitle("Pepe (@pepe) · Mention")`: `document.title` while the view is drawn. */
export function m$documentTitle(node: Node, value: Value<string | null | undefined>): BloomElement {
  documentTitle(value);
  return element(node);
}

/** `.documentLanguage("es")`: the page's `lang` while the view is drawn. */
export function m$documentLanguage(
  node: Node,
  value: Value<string | null | undefined>,
): BloomElement {
  documentLanguage(value);
  return element(node);
}

/** `.documentMeta("description", text)`, `.documentMeta("og:title", text)`: a `<meta>` of the head while the view is drawn. */
export function m$documentMeta(
  node: Node,
  name: string,
  value: Value<string | null | undefined>,
): BloomElement {
  documentMeta(name, value);
  return element(node);
}

/** `.documentLink("canonical", url)`: a `<link rel>` of the head while the view is drawn. */
export function m$documentLink(
  node: Node,
  rel: string,
  value: Value<string | null | undefined>,
): BloomElement {
  documentLink(rel, value);
  return element(node);
}

/** `.documentStructuredData(json)`: a JSON-LD script in the head while the view is drawn. */
export function m$documentStructuredData(
  node: Node,
  value: Value<string | null | undefined>,
): BloomElement {
  documentStructuredData(value);
  return element(node);
}

/**
 * `.link(href)`: the view is a link to `href`, a real `<a href>` around it: the browser shows the address on hover, opens
 * it in a new tab on a middle click or a held modifier key, copies it from its menu, and a keyboard reaches it (Tab, Enter);
 * an address with a scheme (`https:`) on another origin opens in a tab of its own, and an address of the app (a path, or this
 * origin's URL) a plain click follows through the app's router, with no load of the page (`navigator.ts`). A full-width row in a column lends
 * the anchor its box for keyboard focus. Other views keep their layout through `display: contents`.
 * The link has no ink of its own on a stack (a text is drawn as Bloom's inline link: the primary
 * ink, underlined, which its `.foreground()` replaces). With the view's own `.onPress { … }` a plain click runs that in
 * place of the opening (an app's own route) and the browser keeps the other clicks; `none` is no link. The compiler applies
 * it after the rest of the chain, so every other modifier reaches the view, not the anchor.
 */
export function m$link(node: Node, href: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  // A node that is a link of its own (a button, `LinkButton`) takes the address itself.
  if (ownCall(e, 'link', [href])) return e;
  const a = el('a', 'bl-link') as BloomElement;
  a.appendChild(e);
  const focus = pressFocus.get(e);
  bind(href, (address) => {
    // While it has an address the link is the tab stop and the role, and a press on the view needs neither; without one the
    // view is what its `.onPress` made it, a button.
    if (focus) {
      if (address == null) {
        e.tabIndex = 0;
        e.classList.add('bl-pressable');
        if (focus.role) e.setAttribute('role', 'button');
      } else {
        e.removeAttribute('tabindex');
        e.classList.remove('bl-pressable');
        if (focus.role && e.getAttribute('role') === 'button') e.removeAttribute('role');
      }
    }
    if (address == null || refusedLink(address)) {
      a.removeAttribute('href');
      a.removeAttribute('target');
      a.removeAttribute('rel');
      return;
    }
    a.setAttribute('href', address);
    // An address of another origin opens in a tab of its own; one of this page's origin is the app's (below).
    if (/^https?:/i.test(address) && !sameOrigin(address)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    } else {
      a.removeAttribute('target');
      a.removeAttribute('rel');
    }
  });
  a.addEventListener('click', (event) => {
    if (!a.hasAttribute('href')) return;
    // A link is the innermost pressable too: the row it is in does not take its click.
    event.stopPropagation();
    if (e.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      return;
    }
    // A control in the linked view (a row's ⋯ menu, its Follow button) takes the click: the link does not open (`inner-press.ts`).
    if (event.target !== a && yieldToInner(event, e)) return;
    // The keyboard follows a link with a click on the anchor itself: the view's press runs in place of the opening.
    const press = pressRuns.get(e);
    if (press && event.target === a && !isModifiedClick(event)) {
      event.preventDefault();
      press();
      return;
    }
    // With no press of its own, an address of the app goes through its router, not a load of the whole page (`navigator.ts`).
    if (!press) followAppLink(event, a);
  });
  return a;
}

/** Whether `address` (with a scheme) is on the page's own origin. */
function sameOrigin(address: string): boolean {
  const at = globalThis.location;
  if (!at) return false;
  try {
    return new URL(address).origin === at.origin;
  } catch {
    return false;
  }
}

/**
 * `.onHover(enter, leave)`: the pointer is over the view, or the keyboard's focus is inside it (what `:hover` and `:focus-within` answer on
 * the web: a row's actions are there to a mouse and to a keyboard alike). A finger hovers nothing, so a touch never calls it.
 */
export function m$onHover(
  node: Node,
  enter: Value<(() => unknown) | undefined | null> = undefined,
  leave: Value<(() => unknown) | undefined | null> = undefined,
): BloomElement {
  const e = element(node);
  // A view's own nodes get a box here to hear the pointer; it fills the room its parent gives across it, as the nodes it holds did.
  if (!(node instanceof HTMLElement)) e.style.alignSelf = 'stretch';
  let pointer = false;
  let focus = false;
  let over = false;
  const settle = () => {
    const now = pointer || focus;
    if (now === over) return;
    over = now;
    const run = $v(now ? enter : leave) as (() => unknown) | undefined | null;
    if (run) void run();
  };
  e.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    pointer = true;
    settle();
  });
  e.addEventListener('pointerleave', () => {
    pointer = false;
    settle();
  });
  e.addEventListener('focusin', () => {
    focus = true;
    settle();
  });
  e.addEventListener('focusout', (event) => {
    const next = event.relatedTarget as Element | null;
    if (next && e.contains(next)) return;
    focus = false;
    settle();
  });
  return e;
}

// An offstage group can still contain a toolbar with pointer-events: auto
// and native buttons in the tab order. Exclude the whole subtree only when
// both modifiers agree. A pointer-only change must preserve keyboard use.
const passingHits = new WeakSet<HTMLElement>();
const heldByModifiers = new WeakSet<HTMLElement>();

function syncHiddenControls(e: HTMLElement): void {
  if (passingHits.has(e) && e.getAttribute('aria-hidden') === 'true') {
    if (!e.hasAttribute('inert')) {
      heldByModifiers.add(e);
      e.setAttribute('inert', '');
    }
  } else if (heldByModifiers.delete(e)) {
    // Leave inertness owned by an enclosing modal or the host alone.
    e.removeAttribute('inert');
  }
}

/** `.allowsHitTesting(false)` lets the pointer through the view. */
export function m$allowsHitTesting(node: Node, value: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(value, (on) => {
    if (on === false) passingHits.add(e);
    else passingHits.delete(e);
    e.style.pointerEvents = on === false ? 'none' : '';
    syncHiddenControls(e);
  });
  return e;
}

// A descendant that accepts a hold owns this pointer sequence. Ancestors still receive raw events.
const ownedHoldStarts = new WeakSet<PointerEvent>();

/** A sustained primary press. Releasing after a hold never also invokes the tap action. */
export function m$onLongPress(
  node: Node,
  action: Value<(() => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  let stop: (() => void) | undefined;
  let held = false;
  e.addEventListener('pointerdown', (start) => {
    stop?.();
    held = false;
    if (
      selectionStarts.has(start) ||
      ownedHoldStarts.has(start) ||
      !$v(action) ||
      !start.isPrimary ||
      start.button !== 0 ||
      start.defaultPrevented ||
      e.getAttribute('aria-disabled') === 'true' ||
      // A hold on a control inside the view (its Follow, its ⋯) is the control's, as its tap is (`inner-press.ts`).
      innerControl(start, e)
    )
      return;
    ownedHoldStarts.add(start);
    const doc = e.ownerDocument;
    const timer = setTimeout(() => {
      const current = $v(action);
      if (current && e.isConnected && e.getAttribute('aria-disabled') !== 'true') {
        held = true;
        current();
      }
    }, 500);
    const finish = (event: PointerEvent) => {
      if (event.pointerId === start.pointerId) stop?.();
    };
    const move = (event: PointerEvent) => {
      if (
        event.pointerId === start.pointerId &&
        Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 10
      )
        stop?.();
    };
    const cancel = () => {
      clearTimeout(timer);
      doc.removeEventListener('pointerup', finish, true);
      doc.removeEventListener('pointercancel', finish, true);
      doc.removeEventListener('pointermove', move, true);
      doc.defaultView?.removeEventListener('blur', cancel);
      stop = undefined;
    };
    stop = cancel;
    doc.addEventListener('pointerup', finish, true);
    doc.addEventListener('pointercancel', finish, true);
    doc.addEventListener('pointermove', move, true);
    doc.defaultView?.addEventListener('blur', cancel);
  });
  // A mouse's right click is the hold of a desktop: the same action, and the browser's own menu stays shut. (A touch browser sends the
  // `contextmenu` of its long press too: that one is the hold above, which has run already.)
  e.addEventListener('contextmenu', (event) => {
    const current = $v(action);
    if (
      !current ||
      e.getAttribute('aria-disabled') === 'true' ||
      event.defaultPrevented ||
      innerControl(event, e)
    )
      return;
    event.preventDefault();
    if ((event as PointerEvent).pointerType === 'touch' || held) return;
    void current();
  });
  // Touch browsers hit-test again for their compatibility click. A menu opened by
  // the hold can then receive that click on its backdrop instead of on this node.
  e.addEventListener(
    'touchend',
    (event) => {
      if (held && event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  e.addEventListener(
    'click',
    (event) => {
      if (!held || event.detail === 0) return;
      held = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  onCleanup(() => stop?.());
  return e;
}

export function m$disabled(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  // Through a layout wrapper, to the control it holds.
  const control = e.$control ?? e;
  stopInherited(control, 'disabled');
  disable(control, v);
  return e;
}

const ROLES: Record<string, string> = {
  header: 'heading',
  image: 'img',
  adjustable: 'slider',
  summary: 'region',
};

export function m$role(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bind(v, (r) => {
    e.setAttribute('role', ROLES[r] ?? r);
    if (r === 'navigation') onCleanup(() => keepNavigationFocus(e));
  });
  return e;
}

const HIT_SIDES: Record<string, readonly string[]> = {
  all: ['top', 'right', 'bottom', 'left'],
  top: ['top'],
  bottom: ['bottom'],
  horizontal: ['left', 'right'],
  vertical: ['top', 'bottom'],
  left: ['left'],
  right: ['right'],
};

/**
 * `.hitSlop(.md)`, `.hitSlop(.top, 12)`: how far beyond its bounds a press reaches, per physical side, a later
 * one of a side over the earlier. A pseudo-element that grows past the box by that much (`nodes.css`'s
 * `.bl-hit::after`): a click on it is a click on the element, and layout and paint are untouched.
 */
export function m$hitSlop(node: Node, a: Value<string>, b?: Value<string | number>): BloomElement {
  const e = element(node);
  const [edge, slop] = b === undefined ? ['all', a] : [a as unknown as string, b];
  e.classList.add('bl-hit');
  bind(slop, (v) => {
    const rung = tokens.hitSlop[v];
    const points = typeof rung === 'number' ? rung : Number(rung ?? v) || 0;
    for (const side of HIT_SIDES[edge] ?? HIT_SIDES.all!)
      e.style.setProperty(`--bl-hit-${side}`, `${-points}px`);
  });
  return e;
}

/** The ARIA attribute each state of `.accessibilityState(checked: on)` is (`accessibilityState`'s keys). */
const ARIA_STATES: Record<string, string> = {
  checked: 'aria-checked',
  selected: 'aria-selected',
  current: 'aria-current',
  expanded: 'aria-expanded',
  busy: 'aria-busy',
  disabled: 'aria-disabled',
};

/**
 * `.accessibilityState(selected: on)`, `.accessibilityState(expanded: open)`: the view's state for assistive technology, as
 * ARIA states (`mixed` is a checked that is neither). An absent value takes the attribute off.
 */
export function m$accessibilityState(
  node: Node,
  state: Value<Record<string, Value<boolean | string | null | undefined>>>,
): BloomElement {
  const e = element(node);
  const link = e instanceof HTMLAnchorElement;
  const apply = (key: string, on: boolean | string | null | undefined) => {
    const attribute = ARIA_STATES[key];
    if (!attribute) return;
    if (on == null || (key === 'current' && !on)) e.removeAttribute(attribute);
    else e.setAttribute(attribute, key === 'current' ? 'page' : String(on));
  };
  // A selected link already means the current page. Explicit `current` wins,
  // with a single binding per attribute even when both fields are present.
  if (isGetter(state)) {
    bind(state, (all) => {
      for (const key of Object.keys(ARIA_STATES)) {
        if (link && key === 'selected') continue;
        const field = link && key === 'current' && all && !('current' in all) ? 'selected' : key;
        apply(key, $v(all?.[field]));
      }
    });
  } else {
    for (const [key, value] of Object.entries(state)) {
      const implicit = link && key === 'selected';
      if (implicit && 'current' in state) continue;
      bind(value, (on) => apply(implicit ? 'current' : key, on));
    }
  }
  return e;
}

export function m$label(node: Node, v: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  if (ownCall(e, 'label', [v])) return e;
  bind(v, (l) => (l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l)));
  return e;
}

export function m$hint(node: Node, v: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  bind(v, (h) => {
    e.$hint = h;
    describe(e);
  });
  return e;
}

/**
 * `.accessibilityAction("Refresh") { … }`: an action a screen reader offers by its name, beside the view's press
 * (SwiftUI's `accessibilityAction(named:)`, Android's custom actions). ARIA has no named actions: the web says them
 * after the view's `.hint` in its description (`aria-description`), and the view's press stays its keyboard's action.
 * Each one of a chain is one more name; a `none` name offers none.
 */
export function m$accessibilityAction(
  node: Node,
  name: Value<string | null | undefined>,
  _action: Value<(() => unknown) | null | undefined>,
): BloomElement {
  const e = element(node);
  const actions = (e.$actions ??= []);
  const at = actions.length;
  actions.push(null);
  bind(name, (n) => {
    actions[at] = n || null;
    describe(e);
  });
  return e;
}

/** The view's description: its `.hint`, then the names of its `.accessibilityAction`s. */
function describe(e: BloomElement): void {
  const said = [e.$hint, ...(e.$actions ?? [])].filter((part): part is string => !!part);
  if (said.length === 0) e.removeAttribute('aria-description');
  else e.setAttribute('aria-description', said.join(', '));
}

export function m$liveRegion(node: Node, v: Value<string> = 'polite'): BloomElement {
  const e = element(node);
  bind(v, (l) => e.setAttribute('aria-live', l === 'none' ? 'off' : l));
  return e;
}

export function m$accessibilityHidden(node: Node, value: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(value, (hidden) => {
    if (hidden) e.setAttribute('aria-hidden', 'true');
    else e.removeAttribute('aria-hidden');
    syncHiddenControls(e);
  });
  return e;
}

export function m$testID(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  if (ownCall(e, 'testID', [v])) return e;
  bind(v, (id) => e.setAttribute('data-testid', id));
  return e;
}

/**
 * `.id(k)`: a row's key, which `$each` reads at compile time; on the node, its id for what finds a row by it
 * (a list's `.scrollPosition(id:)`).
 */
export function m$id<N extends Node>(node: N, key: unknown): N {
  if (node instanceof HTMLElement && key != null) {
    // A model can notify on every keystroke. The surrounding view slot
    // depends on the identity alone: rebuilding it on every notification
    // removes a focused editor (also losing its IME and scroll position).
    const id = isGetter(key as Value<unknown>) ? $derive(() => $v(key as Value<unknown>))() : key;
    if (id != null) node.dataset.blId = String(id);
    // The shell's bounded host: its pane scrolls the screens, not the window (`marks.ts`, `nodes.css`'s hosts).
    if (id === 'app-shell-bounded') boundedHost();
    if (id === 'app-shell-row' || id === 'app-shell-split') panelRow(node);
  }
  return node;
}

/**
 * `.underlay(view)`: a view behind the page, over its whole box, that does not scroll with it (Gemies' ambient
 * background). The node is wrapped in a box of its own with the view laid under it.
 */
export function m$underlay(node: Node, view: Child): BloomElement {
  const e = element(node);
  const outer: BloomElement = el('div', 'bl-underlaid');
  const layer = el('div', 'bl-underlay');
  layer.setAttribute('aria-hidden', 'true');
  insert(layer, view);
  outer.append(layer, e);
  outer.$control = e;
  return outer;
}

/**
 * `.overlay(view, alignment)`: a view over this one, as SwiftUI's: the size of this one, the view placed in it at `alignment` (centred by
 * default: `top`, `bottom`, `leading`, `trailing` and the four corners). The node and the layer share one grid cell, the layer last, so it is
 * over the node by order; the layer takes no press of its own, only the view's content does, so what is under it stays pressable.
 */
export function m$overlay(
  node: Node,
  view: Child,
  alignment: Value<string> = 'center',
): BloomElement {
  const e = element(node);
  const outer: BloomElement = el('div', 'bl-overlaid');
  // The cell is the view's, so it takes the view's room: as wide as it is offered when the view fills the width (`.frame(width: .full)`), as
  // tall when it fills the height (`bl-wide`, `bl-tall`, `core.ts`). Without it the cell hugged the view, and a full-width box with its
  // overlay (FileUpload's upload, its progress round its edge) was as narrow as its content, centred in its column.
  if (e.classList.contains('bl-fill-w') || e.classList.contains('bl-wide'))
    outer.classList.add('bl-wide');
  if (e.classList.contains('bl-fill-h') || e.classList.contains('bl-tall'))
    outer.classList.add('bl-tall');
  const layer = el('div', 'bl-overlay');
  insert(layer, view);
  bind(alignment, (a) => {
    layer.dataset.align = a || 'center';
  });
  outer.append(e, layer);
  outer.$control = e;
  return outer;
}

/**
 * `.badge(Badge(…))`: a badge on a corner of the view, as the kit's attached badge: the view and the badge share one grid cell (the
 * overlay's, `.bl-overlaid`), so the view keeps its size and place and the badge takes no room; the badge sits on the corner its
 * `.placement` names, its edges 4 past the view's (`nodes.css`, `.bl-badge-attached`). A node with a badge of its own (a tab, a
 * destination) takes it as its own.
 */
export function m$badge(node: Node, badge: Child): BloomElement {
  const e = element(node);
  if (ownCall(e, 'badge', [badge])) return e;
  const outer: BloomElement = el('div', 'bl-overlaid');
  if (e.classList.contains('bl-fill-w') || e.classList.contains('bl-wide'))
    outer.classList.add('bl-wide');
  if (e.classList.contains('bl-fill-h') || e.classList.contains('bl-tall'))
    outer.classList.add('bl-tall');
  const mark = el('span', 'bl-badge-attached');
  insert(mark, badge);
  // The badge's own element is the grid item (its placement is its `data-placement`); anything else is the layer's.
  const item =
    mark.childElementCount === 1 && mark.firstElementChild?.classList.contains('bl-badge')
      ? (mark.firstElementChild as HTMLElement)
      : mark;
  item.classList.add('bl-badge-attached');
  outer.append(e, item);
  outer.$control = e;
  return outer;
}

/**
 * `TextEditor(…).showCount()`: the count of characters under the field, at its trailing end and 4 below it, `count/maxLength` with a
 * `.maxLength` (the kit's textarea footer: caption 12/16 medium, tabular numerals, the faint ink, the error's when the field is
 * invalid). The field and its counter are one column (`.bl-tf-counted`); the field stays the control the rest of the chain reaches.
 */
export function m$showCount(node: Node, on: Value<boolean> = true): BloomElement {
  const e = element(node);
  const control = e.$control ?? e;
  const make = control.$own?.showCount as ((v: Value<boolean>) => HTMLElement) | undefined;
  if (!make) {
    warnUnused('showCount', control);
    return e;
  }
  const outer: BloomElement = el('div', 'bl-tf-counted');
  if (e.classList.contains('bl-fill-w') || e.classList.contains('bl-wide'))
    outer.classList.add('bl-wide');
  outer.append(e, make(on));
  outer.$control = control;
  return outer;
}

// The device reports physical insets. Bloom's horizontal padding is logical
// and may change independently. Keep the declared lengths on inset views
// only, so a reactive padding or a second modifier never adds an inset twice.
interface SafePadding {
  base: Map<string, string>;
  insets: Map<string, string>;
}
const safePaddings = new WeakMap<HTMLElement, SafePadding>();

function applySafePadding(e: HTMLElement, { base, insets }: SafePadding): void {
  const logical = base.has('inline-start') || base.has('inline-end');
  e.classList.toggle('bl-safe-inline', logical);
  for (const side of ['left', 'right']) {
    e.style.setProperty(`--bl-safe-${side}`, logical ? (insets.get(side) ?? '0px') : '');
  }
  // Set missing physical edges first. Replay explicit declarations in order
  // so that a leading inset still overrides the correct side after changing direction.
  for (const side of [...ALL, 'inline-start', 'inline-end'])
    e.style.removeProperty(`padding-${side}`);
  for (const [side, inset] of insets) {
    if (!base.has(side)) e.style.setProperty(`padding-${side}`, `calc(0px + ${inset})`);
  }
  for (const [side, length] of base) {
    const extra = side.startsWith('inline-') ? `var(--bl-safe-${side})` : insets.get(side);
    e.style.setProperty(`padding-${side}`, extra ? `calc(${length} + ${extra})` : length);
  }
}

/**
 * `.safeAreaPadding(.bottom)`: the edge keeps clear of the device's safe area (a notch, a gesture bar): its padding grows by the
 * page's `env(safe-area-inset-*)`, which is 0 where the page has none. `.safeAreaPadding(.bottom, .content)`, the content's safe area: at
 * the foot nothing while the app's bottom toolbar takes its room there (`.tabs`, `.docked`: the page already ends at the bar's top edge,
 * over the device's safe area; `--bl-content-foot`, `bottom-bar.ts`), else the device's, so a reel's caption is never padded twice.
 */
export function m$safeAreaPadding<N extends Node>(
  node: N,
  edge: Value<string> = 'all',
  source?: Value<string>,
): BloomElement {
  const e = element(node);
  let safe = safePaddings.get(e);
  if (!safe) {
    const base = new Map<string, string>();
    for (let i = 0; i < e.style.length; i++) {
      const key = e.style.item(i);
      if (key.startsWith('padding-')) base.set(key.slice(8), e.style.getPropertyValue(key));
    }
    safe = { base, insets: new Map() };
    safePaddings.set(e, safe);
  }
  const content = $v(source) === 'content';
  let previous: readonly string[] = [];
  bind(edge, (side) => {
    for (const s of previous) safe.insets.delete(s);
    previous = side === 'horizontal' ? ['left', 'right'] : (EDGES[side] ?? ALL);
    for (const s of previous) {
      const inset =
        content && s === 'bottom'
          ? 'var(--bl-content-foot, env(safe-area-inset-bottom, 0px))'
          : `env(safe-area-inset-${s}, 0px)`;
      safe.insets.set(s, inset);
    }
    applySafePadding(e, safe);
  });
  return e;
}

/**
 * `.tabBarStyle(.bare)` on a `NavigationStack(tabs:)`: the tab bar's look (`bare`: no capsule and no labels, a plate on the tab in
 * front; the glass capsule otherwise), the bar's own `style`.
 */
export function m$tabBarStyle(node: Node, style: Value<string>): BloomElement {
  const e = element(node);
  const bar = e.querySelector<BloomElement>('.bl-bottom-bar');
  if (bar) ownCall(bar, 'style', [style]);
  return e;
}

/** `.navigationBarBackButtonHidden()`: a pushed screen draws no Back of its own. */
export function m$navigationBarBackButtonHidden(
  node: Node,
  hidden: Value<boolean> = true,
): BloomElement {
  const e = element(node);
  bind(hidden, (on) => e.toggleAttribute('data-no-back', !!on));
  return e;
}

/**
 * The view's `transform`, written from its parts in one order: `.offset`'s `translate` first, then `.rotation3DEffect`'s
 * `perspective()` and `rotate3d()`, so a turn in depth is seen from in front of the view's anchor wherever its offset moves
 * it, as SwiftUI turns a view inside its `.offset` and Compose draws the turn in the view's own layer. Each part keeps its
 * functions from one value to the next, so an `.animation()` transitions each of them (CSS interpolates the lists pairwise).
 */
function setTransform(e: BloomElement, part: 'offset' | 'turn3D', value: string): void {
  const parts = e.$transform ?? {};
  e.$transform = parts;
  parts[part] = value;
  e.style.transform = [parts.offset, parts.turn3D].filter(Boolean).join(' ');
}

/** `.offset(x: "2xs", y: "2xs")`: the view drawn displaced from where it is laid out, its place in the flow kept. */
export function m$offset(
  node: Node,
  by: Value<{ x?: string | number; y?: string | number }>,
): BloomElement {
  const e = element(node);
  bind(by, (o) => {
    const x = o?.x === undefined ? '0px' : space(o.x);
    const y = o?.y === undefined ? '0px' : space(o.y);
    setTransform(e, 'offset', `translate(${x}, ${y})`);
  });
  return e;
}

/**
 * `.rotation3DEffect(.degrees(48), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` (SwiftUI's), lowered to
 * the degrees, the axis and the perspective: the view turned in depth about its anchor (`.anchor`, the centre by default),
 * its layout the unturned one's. The perspective is the eye's distance from the view in points (CSS's `perspective()`), the
 * eye in front of the anchor; with none the turn is flat (no foreshortening). A positive turn about the vertical axis takes
 * the trailing edge away from the eye. Written into the view's `transform` after its offset (`setTransform`), so it composes
 * with `.offset`, `.scale` and `.rotation` (CSS's own properties) and plays under `.animation`.
 */
export function m$rotation3DEffect(
  node: Node,
  degrees: Value<number>,
  axis: Value<readonly number[]>,
  perspective?: Value<number | null | undefined>,
): BloomElement {
  const e = element(node);
  bind($rAll(degrees, axis, perspective), ([d, [x = 0, y = 0, z = 0] = [], p]) => {
    const turn = `rotate3d(${x}, ${y}, ${z}, ${Number.isFinite(d) ? d : 0}deg)`;
    setTransform(e, 'turn3D', p != null && p > 0 ? `perspective(${p}px) ${turn}` : turn);
  });
  return e;
}

/** `.alignment(.bottomTrailing)`: where a ZStack puts what it holds (the grid's own placement), the centre by default. */
export function m$alignment(node: Node, where: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  bind(where, (value) => {
    if (value) e.dataset.alignment = value;
    else delete e.dataset.alignment;
  });
  return e;
}

/** `.haptics(enabled)`: the web has no haptic to turn off, so the view is the node, and nothing is drawn for it. */
export function m$haptics<N extends Node>(node: N, _enabled: unknown): N {
  return node;
}

/**
 * `.colorScope(.dark)`, `.colorPreset(.gemies)`, `.seed(accent)`: the view and what is inside it drawn in a colour
 * scheme and recipe of its own (see `theme.ts`). A value that is none leaves the scope's as it is.
 */
export function m$colorScope(node: Node, mode: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  startClaim(e);
  bind(mode, (value) => scopeTo(e, (target) => setScheme(target, value ?? undefined)));
  return e;
}

/** One part of the view's colour recipe (`theme.ts`' `Recipe`), set for the view and, as its screen's claim, for what the screen colours. */
function recipePart(
  node: Node,
  part: keyof Recipe,
  value: Value<string | number | null | undefined>,
): BloomElement {
  const e = element(node);
  startClaim(e);
  bind(value, (v) => {
    scopeTo(e, (target) => setColour(target, part, v ?? undefined));
    claimColour(e, part, v ?? undefined);
  });
  return e;
}

export function m$colorPreset(node: Node, preset: Value<string | null | undefined>): BloomElement {
  return recipePart(node, 'preset', preset);
}

export function m$seed(node: Node, seed: Value<string | null | undefined>): BloomElement {
  return recipePart(node, 'seed', seed);
}

/**
 * `.imageSeed(url)`: the view's colour is the one Bloom's engine finds in this picture (an avatar, a banner, a post's media): its best seed,
 * from which the whole theme is made as from any seed colour (`image-seed.ts`). A picture read before is drawn on the view's first frame;
 * until a new one is read, or when it cannot be (none, a failed picture, another origin's that does not allow it), the colour around the
 * view stays.
 */
export function m$imageSeed(node: Node, url: Value<string | null | undefined>): BloomElement {
  const e = element(node);
  startClaim(e);
  let asked = 0;
  const give = (seed: string | undefined) => {
    scopeTo(e, (target) => setColour(target, 'seed', seed));
    claimColour(e, 'seed', seed);
  };
  bind(url, (value) => {
    const mine = ++asked;
    if (!value) return give(undefined);
    const known = knownImageSeed(value);
    if (known) return give(known);
    void imageSeed(value).then((seed) => {
      if (mine === asked && seed) give(seed);
    });
  });
  return e;
}

/**
 * `.colorPalette(palette)`: the palette of the view's colour as the server solved it where the colour was saved (a profile's, an account's
 * theme), so the view is drawn in it on its first frame with no solving on the page; an array gives each palette it holds. Anything that
 * is no palette (none) changes nothing.
 */
export function m$colorPalette<T extends Node>(node: T, palette: Value<unknown>): T {
  // A palette registers colours without styling a box. Keep a lazy view's region
  // intact, so a bounded row still fills its parent when the view arrives.
  bind(palette, (value) => givePalette(value));
  return node;
}

/** `.secondarySeed("#rrggbb")`: the secondary accent family is this colour, not the engine's rotation of the seed. */
export function m$secondarySeed(node: Node, seed: Value<string | null | undefined>): BloomElement {
  return recipePart(node, 'secondary', seed);
}

/** `.tertiarySeed("#rrggbb")`: the tertiary accent family is this colour. */
export function m$tertiarySeed(node: Node, seed: Value<string | null | undefined>): BloomElement {
  return recipePart(node, 'tertiary', seed);
}

/** `.colorVariant(.expressive)`: how the engine turns the seed's tones into roles (`vivid` is every preset's). */
export function m$colorVariant(
  node: Node,
  variant: Value<string | null | undefined>,
): BloomElement {
  return recipePart(node, 'variant', variant);
}

/** `.contrast(0.5)`: the engine's contrast level, -1 (low) to 1 (high). */
export function m$contrast(node: Node, level: Value<number | null | undefined>): BloomElement {
  return recipePart(node, 'contrast', level);
}

/** `.expandedPanel(.main)`: the front screen's request, scoped to its own row. */
export function m$expandedPanel(node: Node, panel: Value<string>): BloomElement {
  const view = element(node);
  requestPanel(view, panel);
  return view;
}

/**
 * `.panelGap(.sm)`: the room a framed panel keeps from the window's edge and from the next panel, for the view and what is inside it (the shell's `gutter`). It is the page's
 * tokens' own (`--bl-panel-gap`), so the panels, the toolbars that stick at their edge and a Deck's rows all read it.
 */
export function m$panelGap(
  node: Node,
  value: Value<string | number | null | undefined>,
): BloomElement {
  const e = element(node);
  bindStyle(e, value, (gap) => ({ '--bl-panel-gap': space(gap) }));
  return e;
}

// ---- a node's own --------------------------------------------------------------------

/**
 * `.name(…)` as the node's own handler. Each is `@__PURE__`: a page that never calls one leaves it
 * out of its bundle.
 */
function ownModifier(name: string) {
  return (node: Node, ...args: unknown[]): BloomElement => {
    const e = element(node);
    const control = e.$control ?? e;
    stopInherited(control, name);
    if (!ownCall(control, name, args)) warnUnused(name, control);
    return e;
  };
}

/** The (modifier, node kind) pairs already warned about: a view built again and again warns once, never once a build. */
const warnedUnused = new Set<string>();

/**
 * Forgets the warnings given, so the next view that takes a modifier that does nothing on its node warns again: for a harness that
 * mounts many views and reads each one's warnings (`scripts/modifier-coverage-web.ts`), where a warning given once per page would
 * be read only for the first view that earned it.
 */
export function forgetUnusedWarnings(): void {
  warnedUnused.clear();
}

/** Warns, once for each modifier and kind of node, that a node took a modifier that does nothing on it. */
function warnUnused(name: string, e: BloomElement): void {
  const kind = e.$kind ?? e.classList[0] ?? e.localName;
  const key = `${name}\u0000${kind}`;
  if (warnedUnused.has(key) || !globalThis.console) return;
  warnedUnused.add(key);
  console.warn(`Bloom DOM: .${name}() does nothing on this node (${kind})`);
}

/** The page's heading elements by level, `h1` first. */
const HEADING_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
] as const satisfies readonly (keyof HTMLElementTagNameMap)[];

/**
 * A text that is a heading has its words in the page's own `<h1>` to `<h6>` too (`.bl-text-heading`, which draws nothing), where the
 * view is under `.environment(headingElements, true)`: the document's outline is its tags, which a search engine reads where it reads
 * no role. The text keeps the heading's role, so assistive technology is told of one heading (the element is presentation). Anywhere
 * else a heading text is the role alone, as it was.
 */
function outlineHeading(e: BloomElement, level: number | null | undefined): void {
  if (!e.classList.contains('bl-text')) return;
  if (!$v(context()?.env?.get('headingElements') as Value<boolean | undefined>)) return;
  const held = e.querySelector(':scope > .bl-text-heading');
  if (held) held.replaceWith(...held.childNodes);
  if (level == null) return;
  const heading = el(
    HEADING_TAGS[Math.min(6, Math.max(1, Math.round(level))) - 1]!,
    'bl-text-heading',
  );
  heading.setAttribute('role', 'presentation');
  heading.append(...e.childNodes);
  e.appendChild(heading);
}

/**
 * `.headingLevel(2)`: what level of heading the view is for assistive technology, and nothing it draws (Compose's
 * `semantics { heading() }`, SwiftUI's `.accessibilityHeading(.h2)`; a text is the page's `<h2>` too under `headingElements`, `outlineHeading`). A node with a heading of its own takes it (a top
 * toolbar's title), a screen gives it to its top toolbar, and any other view is the heading (`role="heading"`,
 * `aria-level`); `none` takes it off.
 */
export function m$headingLevel(node: Node, level: Value<number | null | undefined>): BloomElement {
  const e = element(node);
  if (ownCall(e.$control ?? e, 'headingLevel', [level])) return e;
  const topToolbar = e.classList.contains('bl-top-toolbar-screen')
    ? e.querySelector<HTMLElement>(':scope > .bl-top-toolbar')
    : null;
  if (topToolbar && ownCall(topToolbar, 'headingLevel', [level])) return e;
  bind(level, (n) => {
    outlineHeading(e, n);
    if (n == null) {
      e.removeAttribute('aria-level');
      if (e.getAttribute('role') === 'heading') e.removeAttribute('role');
      return;
    }
    e.setAttribute('role', 'heading');
    e.setAttribute('aria-level', String(n));
  });
  return e;
}

// The app's own nodes' (`app-nodes.ts`: tabs, a scroll area, the AI chat's turns, a context menu).
export const m$count = /* @__PURE__ */ ownModifier('count');
export const m$iconOnly = /* @__PURE__ */ ownModifier('iconOnly');
/** `.linkTone(.primary)` on a plain button: Bloom's link action, in the tone's ink (`nodes.ts`, `Button`). */
export const m$linkTone = /* @__PURE__ */ ownModifier('linkTone');
// A button's own (`nodes.ts`): its click reaches no pressable around it.
export const m$stopPropagation = /* @__PURE__ */ ownModifier('stopPropagation');
export const m$reorderable = /* @__PURE__ */ ownModifier('reorderable');
export const m$fullWidth = /* @__PURE__ */ ownModifier('fullWidth');
// A social button's verb: "Continue with", "Sign in with", "Sign up with" (`social-button.ts`).
export const m$intent = /* @__PURE__ */ ownModifier('intent');
export const m$onReorder = /* @__PURE__ */ ownModifier('onReorder');
/** `.onDragChange { dragging in … }` on a `SortableChipRow`: a drag began or ended (`sortable-chip-row.ts`). */
export const m$onDragChange = /* @__PURE__ */ ownModifier('onDragChange');
export const m$dragTranslation = /* @__PURE__ */ ownModifier('dragTranslation');
export const m$pressOpenTab = /* @__PURE__ */ ownModifier('pressOpenTab');
export const m$scrollbarSide = /* @__PURE__ */ ownModifier('scrollbarSide');
export const m$safeAreaInset = /* @__PURE__ */ ownModifier('safeAreaInset');
export const m$safeAreaBar = /* @__PURE__ */ ownModifier('safeAreaBar');
export const m$selectable = /* @__PURE__ */ ownModifier('selectable');
export const m$presentedAt = /* @__PURE__ */ ownModifier('presentedAt');
export const m$actions = /* @__PURE__ */ ownModifier('actions');
export const m$titleReveal = /* @__PURE__ */ ownModifier('titleReveal');
/** `TopToolbar(…).tone(.onImage)`: the toolbar floats over a picture (`top-toolbar.ts`). */
export const m$tone = /* @__PURE__ */ ownModifier('tone');
export const m$titleLayout = /* @__PURE__ */ ownModifier('titleLayout');
export const m$titleAppearance = /* @__PURE__ */ ownModifier('titleAppearance');
export const m$titleVisual = /* @__PURE__ */ ownModifier('titleVisual');
/** `TopToolbar(…).accessory { … }`: a row under the bar's row (a page's tabs, `top-toolbar.ts`). */
export const m$accessory = /* @__PURE__ */ ownModifier('accessory');
export const m$titleAction = /* @__PURE__ */ topToolbarModifier('titleAction');
export const m$title = /* @__PURE__ */ topToolbarModifier('title');
export const m$subtitle = /* @__PURE__ */ topToolbarModifier('subtitle');
export const m$description = /* @__PURE__ */ ownModifier('description');
export const m$descriptionLines = /* @__PURE__ */ ownModifier('descriptionLines');
export const m$leadingView = /* @__PURE__ */ ownModifier('leadingView');
export const m$value = /* @__PURE__ */ ownModifier('value');
export const m$chevron = /* @__PURE__ */ ownModifier('chevron');
export const m$decoration = /* @__PURE__ */ ownModifier('decoration');
export const m$trailing = /* @__PURE__ */ ownModifier('trailing');
export const m$wrapControl = /* @__PURE__ */ ownModifier('wrapControl');
export const m$separator = /* @__PURE__ */ ownModifier('separator');
export const m$size = /* @__PURE__ */ ownModifier('size');
/**
 * `.controlSize()` sets the size every control inside takes when it names none: the compiler
 * lowers it to the environment around the chain (`$provide`), and the node itself does not take it,
 * as on the React path (`.size()` is its own).
 */
export function m$controlSize(node: Node, _size?: unknown): BloomElement {
  return element(node);
}
export const m$style = /* @__PURE__ */ ownModifier('style');
export const m$tint = /* @__PURE__ */ ownModifier('tint');
export const m$pressed = /* @__PURE__ */ ownModifier('pressed');
export const m$colors = /* @__PURE__ */ ownModifier('colors');
export const m$trackTint = /* @__PURE__ */ ownModifier('trackTint');
export const m$backdrop = /* @__PURE__ */ ownModifier('backdrop');
export const m$thickness = /* @__PURE__ */ ownModifier('thickness');
export const m$rangeLabels = /* @__PURE__ */ ownModifier('rangeLabels');
/** `.segments(values, tints)`: a `Meter`'s fill drawn as several shares of its total, each in its tint (`display.ts`). */
export const m$segments = /* @__PURE__ */ ownModifier('segments');
/** A `Meter`'s or a `ProgressBar`'s own: its reading, no role, its corner, how its fill eases, and its entrance. */
export const m$valueText = /* @__PURE__ */ ownModifier('valueText');
export const m$decorative = /* @__PURE__ */ ownModifier('decorative');
export const m$barCorner = /* @__PURE__ */ ownModifier('barCorner');
export const m$fillDuration = /* @__PURE__ */ ownModifier('fillDuration');
export const m$reveal = /* @__PURE__ */ ownModifier('reveal');
export const m$revealMotion = /* @__PURE__ */ ownModifier('revealMotion');
// A collapsible's reveal (`collapsible.ts`).
export const m$revealsOnAppear = /* @__PURE__ */ ownModifier('revealsOnAppear');
export const m$keepsMounted = /* @__PURE__ */ ownModifier('keepsMounted');
// A chip row's room at its ends and for its chips' focus rings (`app-nodes.ts`).
export const m$contentInset = /* @__PURE__ */ ownModifier('contentInset');
export const m$ringInset = /* @__PURE__ */ ownModifier('ringInset');
export const m$filled = /* @__PURE__ */ ownModifier('filled');
export const m$gridLines = /* @__PURE__ */ ownModifier('gridLines');
/** `.referenceLine(fraction)`, `.bars([fractions])`: a chart plot's previous close and its volume bars (`chart-plot.ts`). */
export const m$referenceLine = /* @__PURE__ */ ownModifier('referenceLine');
export const m$bars = /* @__PURE__ */ ownModifier('bars');
/**
 * `.contentTransition(.numeric, value)`: how a `Text`'s change plays (`content-transition.ts`). Its own function, not a `Text`
 * handler, so a page that rolls no text carries none of it.
 */
export function m$contentTransition(
  node: Node,
  kind: Value<string>,
  value?: Value<unknown>,
): BloomElement {
  const e = element(node);
  if (e.classList.contains('bl-text')) contentTransition(e, kind, value);
  else warnUnused('contentTransition', e);
  return e;
}
export const m$palette = /* @__PURE__ */ ownModifier('palette');
/** `.color(…)`: an `EdgeScrim`'s colour. */
export const m$color = /* @__PURE__ */ ownModifier('color');
export const m$shape = /* @__PURE__ */ ownModifier('shape');
/** A `Shape`'s own (`display.ts`): its paint, the border inside its outline, and the picture cut to it. */
export const m$fill = /* @__PURE__ */ ownModifier('fill');
export const m$stroke = /* @__PURE__ */ ownModifier('stroke');
export const m$image = /* @__PURE__ */ ownModifier('image');
export const m$loading = /* @__PURE__ */ ownModifier('loading');
export const m$readOnly = /* @__PURE__ */ ownModifier('readOnly');
export const m$indeterminate = /* @__PURE__ */ ownModifier('indeterminate');
export const m$detached = /* @__PURE__ */ ownModifier('detached');
export const m$dragIndicator = /* @__PURE__ */ ownModifier('dragIndicator');
export const m$material = /* @__PURE__ */ ownModifier('material');
export const m$presentationBackground = /* @__PURE__ */ ownModifier('presentationBackground');
export const m$scrollable = /* @__PURE__ */ ownModifier('scrollable');
export const m$sizing = /* @__PURE__ */ ownModifier('sizing');
export const m$presentationCornerRadius = /* @__PURE__ */ ownModifier('presentationCornerRadius');
export const m$bleed = /* @__PURE__ */ ownModifier('bleed');
// `BottomSheet(…).keyboardAvoiding(false)`: the sheet's own (`sheet.ts`); a page's keyboard already overlays a sheet on the DOM.
export const m$keyboardAvoiding = /* @__PURE__ */ ownModifier('keyboardAvoiding');
export const m$interactiveDismissDisabled = /* @__PURE__ */ ownModifier(
  'interactiveDismissDisabled',
);
export const m$onDismissAttempt = /* @__PURE__ */ ownModifier('onDismissAttempt');
export const m$presented = /* @__PURE__ */ ownModifier('presented');
export function m$topToolbar(
  node: Node,
  value: Parameters<typeof attachTopToolbar>[1] | Record<string, unknown>,
): BloomElement {
  const e = element(node);
  const owner = e.$control ?? e;
  // A Dialog's header is the same TopToolbar (`nodes.ts`): built here, from a toolbar or from the old `{ title, largeTitle }`, and handed with the
  // screen's builder, so the dialog draws no header of its own.
  if (owner.classList.contains('bl-dialog-anchor')) {
    const bar = value instanceof HTMLElement ? (value as BloomElement) : dialogToolbar(value);
    if (ownCall(owner, 'topToolbar', [bar, attachTopToolbar])) return e;
  }
  if (ownCall(owner, 'topToolbar', [value])) return e;
  return attachTopToolbar(e, value as Parameters<typeof attachTopToolbar>[1]);
}
/** The old dialog header (`{ title, largeTitle }`, Bloom's `DialogHeaderConfig`) as the TopToolbar it is: its title, large unless it says not. */
function dialogToolbar(value: unknown): BloomElement {
  const config = (value ?? {}) as { title?: Value<string>; largeTitle?: Value<boolean> };
  const bar = TopToolbar($r(() => $v(config.title) ?? '') as never);
  ownCall(bar, 'titleDisplay', [$r(() => ($v(config.largeTitle) === false ? 'inline' : 'large'))]);
  return bar;
}
function screenOption(
  node: Node,
  name: 'topToolbarPlacement' | 'screenScroll',
  value: Value<string>,
): BloomElement {
  const e = element(node);
  bind(value, (placement) => {
    e.dataset[name] = placement;
    if (e.parentElement?.classList.contains('bl-top-toolbar-viewport')) {
      e.parentElement.parentElement!.dataset[name] = placement;
    }
  });
  return e;
}
export function m$screenScroll(node: Node, value: Value<string>): BloomElement {
  return screenOption(node, 'screenScroll', value);
}
export function m$topToolbarPlacement(node: Node, value: Value<string>): BloomElement {
  return screenOption(node, 'topToolbarPlacement', value);
}
function topToolbarModifier(name: string) {
  return (node: Node, ...args: unknown[]): BloomElement => {
    const e = element(node);
    if (ownCall(e, name, args)) return e;
    const topToolbar = e.classList.contains('bl-top-toolbar-screen')
      ? e.querySelector<HTMLElement>(':scope > .bl-top-toolbar')
      : null;
    if (topToolbar && ownCall(topToolbar, name, args)) return e;
    const next = TopToolbar();
    ownCall(next, name, args);
    return attachTopToolbar(e, next);
  };
}
export const m$onBack = /* @__PURE__ */ topToolbarModifier('onBack');
export const m$toolbar = /* @__PURE__ */ topToolbarModifier('toolbar');
export const m$toolbarLeading = /* @__PURE__ */ topToolbarModifier('toolbarLeading');
export const m$search = /* @__PURE__ */ ownModifier('search');
export const m$collapsible = /* @__PURE__ */ ownModifier('collapsible');
export const m$backLabel = /* @__PURE__ */ topToolbarModifier('backLabel');
export const m$scrollEdge = /* @__PURE__ */ topToolbarModifier('scrollEdge');
export const m$presentation = /* @__PURE__ */ ownModifier('presentation');
export const m$titleDisplay = /* @__PURE__ */ ownModifier('titleDisplay');
export const m$inPage = /* @__PURE__ */ ownModifier('inPage');
export const m$titleAlign = /* @__PURE__ */ ownModifier('titleAlign');
export const m$titleWeight = /* @__PURE__ */ ownModifier('titleWeight');
export const m$safeArea = /* @__PURE__ */ ownModifier('safeArea');
export const m$dismissOnBackdrop = /* @__PURE__ */ ownModifier('dismissOnBackdrop');
export const m$onDismissed = /* @__PURE__ */ ownModifier('onDismissed');
// A list's own (`list.ts`).
export const m$headerContent = /* @__PURE__ */ ownModifier('headerContent');
export const m$footerContent = /* @__PURE__ */ ownModifier('footerContent');
export const m$emptyState = /* @__PURE__ */ ownModifier('emptyState');
export const m$floatingContent = /* @__PURE__ */ ownModifier('floatingContent');
export const m$itemKey = /* @__PURE__ */ ownModifier('itemKey');
export const m$estimatedItemSize = /* @__PURE__ */ ownModifier('estimatedItemSize');
export const m$onEndReached = /* @__PURE__ */ ownModifier('onEndReached');
export const m$contentMargins = /* @__PURE__ */ ownModifier('contentMargins');
export const m$contentMaxWidth = /* @__PURE__ */ ownModifier('contentMaxWidth');
export const m$contentGrows = /* @__PURE__ */ ownModifier('contentGrows');
export const m$itemType = /* @__PURE__ */ ownModifier('itemType');
export const m$columns = /* @__PURE__ */ ownModifier('columns');
// Grid's own (`nodes.ts`): its fixed tracks, its least cell width, its cells drawn at their row's height, and its cells down columns.
export const m$fixedColumns = /* @__PURE__ */ ownModifier('fixedColumns');
export const m$minCellWidth = /* @__PURE__ */ ownModifier('minCellWidth');
export const m$stretchItems = /* @__PURE__ */ ownModifier('stretchItems');
export const m$flow = /* @__PURE__ */ ownModifier('flow');
export const m$itemLayout = /* @__PURE__ */ ownModifier('itemLayout');
export const m$refreshable = /* @__PURE__ */ ownModifier('refreshable');
export const m$trace = /* @__PURE__ */ ownModifier('trace');
export const m$traceLoop = /* @__PURE__ */ ownModifier('traceLoop');
export const m$traceStroke = /* @__PURE__ */ ownModifier('traceStroke');
export const m$traceAccent = /* @__PURE__ */ ownModifier('traceAccent');
export const m$stickyIndices = /* @__PURE__ */ ownModifier('stickyIndices');
export const m$restorationKey = /* @__PURE__ */ ownModifier('restorationKey');
export const m$headerFitsContent = /* @__PURE__ */ ownModifier('headerFitsContent');
export const m$tuning = /* @__PURE__ */ ownModifier('tuning');
export const m$screen = /* @__PURE__ */ ownModifier('screen');
export const m$scrollbar = /* @__PURE__ */ ownModifier('scrollbar');
export { m$scrollButtons } from './scroll-buttons';
export const m$scrollTargetBehavior = /* @__PURE__ */ ownModifier('scrollTargetBehavior');
export const m$scrollDismissesKeyboard = /* @__PURE__ */ ownModifier('scrollDismissesKeyboard');
export const m$keyboardTaps = /* @__PURE__ */ ownModifier('keyboardTaps');
export const m$keyboardNavigation = /* @__PURE__ */ ownModifier('keyboardNavigation');
export const m$onAwayFromTop = /* @__PURE__ */ ownModifier('onAwayFromTop');
export const m$onAwayFromBottom = /* @__PURE__ */ ownModifier('onAwayFromBottom');
export const m$defaultScrollAnchor = /* @__PURE__ */ ownModifier('defaultScrollAnchor');
// A ScrollArea's request to go to its end (`app-nodes.ts`).
export const m$scrollToEnd = /* @__PURE__ */ ownModifier('scrollToEnd');
export const m$scrollPosition = /* @__PURE__ */ ownModifier('scrollPosition');
// The display and chat nodes' own (`display.ts`, `chat.ts`, `markdown.ts`).
export const m$dot = /* @__PURE__ */ ownModifier('dot');
export const m$max = /* @__PURE__ */ ownModifier('max');
export const m$placement = /* @__PURE__ */ ownModifier('placement');
export const m$selected = /* @__PURE__ */ ownModifier('selected');
// A list row's (`rows.ts`: `ListItem`) and a button group's (`ButtonGroup`).
export const m$content = /* @__PURE__ */ ownModifier('content');
export const m$pinned = /* @__PURE__ */ ownModifier('pinned');
export const m$activeIcon = /* @__PURE__ */ ownModifier('activeIcon');
export const m$countFormat = /* @__PURE__ */ ownModifier('countFormat');
export const m$showZeroCounts = /* @__PURE__ */ ownModifier('showZeroCounts');
export const m$popOnActivate = /* @__PURE__ */ ownModifier('popOnActivate');
export const m$rollCount = /* @__PURE__ */ ownModifier('rollCount');
export const m$supporting = /* @__PURE__ */ ownModifier('supporting');
export const m$supportingLines = /* @__PURE__ */ ownModifier('supportingLines');
export const m$density = /* @__PURE__ */ ownModifier('density');
export const m$compactPadding = /* @__PURE__ */ ownModifier('compactPadding');
export const m$active = /* @__PURE__ */ ownModifier('active');
// A list row's selection (`rows.ts`): its checkbox over a binding and the checkbox's name (`.selecting` is below, an avatar selection's too).
export const m$checkable = /* @__PURE__ */ ownModifier('checkable');
export const m$selectionLabel = /* @__PURE__ */ ownModifier('selectionLabel');
export const m$dividers = /* @__PURE__ */ ownModifier('dividers');
export const m$separated = /* @__PURE__ */ ownModifier('separated');
export const m$toggle = /* @__PURE__ */ ownModifier('toggle');
export const m$onClose = /* @__PURE__ */ ownModifier('onClose');
export const m$onSearch = /* @__PURE__ */ ownModifier('onSearch');
export const m$footerAction = /* @__PURE__ */ ownModifier('footerAction');
export const m$hue = /* @__PURE__ */ ownModifier('hue');
export const m$media = /* @__PURE__ */ ownModifier('media');
export const m$secondaryAction = /* @__PURE__ */ ownModifier('secondaryAction');
export const m$illustration = /* @__PURE__ */ ownModifier('illustration');
export const m$suggestions = /* @__PURE__ */ ownModifier('suggestions');
export const m$suggestionsLabel = /* @__PURE__ */ ownModifier('suggestionsLabel');
export const m$caption = /* @__PURE__ */ ownModifier('caption');
export const m$verified = /* @__PURE__ */ ownModifier('verified');
export const m$live = /* @__PURE__ */ ownModifier('live');
export const m$liveBadge = /* @__PURE__ */ ownModifier('liveBadge');
export const m$presence = /* @__PURE__ */ ownModifier('presence');
export const m$cornerRadius = /* @__PURE__ */ ownModifier('cornerRadius');
export const m$motion = /* @__PURE__ */ ownModifier('motion');
export const m$mood = /* @__PURE__ */ ownModifier('mood');
export const m$paused = /* @__PURE__ */ ownModifier('paused');
// A meter that fills over a time (`display.ts`): its length and what runs once it is full; a pager's turn between pages (`pager.ts`).
export const m$timer = /* @__PURE__ */ ownModifier('timer');
export const m$onComplete = /* @__PURE__ */ ownModifier('onComplete');
/** `.onScrub { value in … }`: a progress bar a finger moves (grows on touch, shows its knob), given the value where it comes to rest. */
export const m$onScrub = /* @__PURE__ */ ownModifier('onScrub');
export const m$pageTransition = /* @__PURE__ */ ownModifier('pageTransition');
export const m$interactive = /* @__PURE__ */ ownModifier('interactive');
export const m$portrait = /* @__PURE__ */ ownModifier('portrait');
// An avatar group's and an agent avatar selection's own.
export const m$total = /* @__PURE__ */ ownModifier('total');
export const m$overflow = /* @__PURE__ */ ownModifier('overflow');
export const m$ringColor = /* @__PURE__ */ ownModifier('ringColor');
export const m$initials = /* @__PURE__ */ ownModifier('initials');
export const m$variant = /* @__PURE__ */ ownModifier('variant');
export const m$selecting = /* @__PURE__ */ ownModifier('selecting');
export const m$onToggle = /* @__PURE__ */ ownModifier('onToggle');
export const m$revealOnHover = /* @__PURE__ */ ownModifier('revealOnHover');
// A hover card's own (`hover-card.ts`).
export const m$openDelay = /* @__PURE__ */ ownModifier('openDelay');
export const m$closeDelay = /* @__PURE__ */ ownModifier('closeDelay');
export const m$side = /* @__PURE__ */ ownModifier('side');
export const m$padded = /* @__PURE__ */ ownModifier('padded');
// An activity heatmap's own (`activity-heatmap.ts`).
export const m$days = /* @__PURE__ */ ownModifier('days');
export const m$endDate = /* @__PURE__ */ ownModifier('endDate');
export const m$levels = /* @__PURE__ */ ownModifier('levels');
export const m$emptyTint = /* @__PURE__ */ ownModifier('emptyTint');
export const m$cellSize = /* @__PURE__ */ ownModifier('cellSize');
export const m$weekStart = /* @__PURE__ */ ownModifier('weekStart');
export const m$labels = /* @__PURE__ */ ownModifier('labels');
// A date picker's and a time field's own (`date-picker.ts`): the days or times that can be chosen, the arrows' step, how a time is
// drawn and the language its months and words speak.
export const m$bounds = /* @__PURE__ */ ownModifier('bounds');
export const m$unavailable = /* @__PURE__ */ ownModifier('unavailable');
export const m$step = /* @__PURE__ */ ownModifier('step');
export const m$hourFormat = /* @__PURE__ */ ownModifier('hourFormat');
export const m$locale = /* @__PURE__ */ ownModifier('locale');
export const m$onPressDay = /* @__PURE__ */ ownModifier('onPressDay');
// A slider's own (`slider.ts`): what a key moves it, its thumb's side, its fill's, rail's and thumb's colours, whether its value is shown
// over the thumb, what it is given where a drag comes to rest, and how its value is written.
export const m$keyboardStep = /* @__PURE__ */ ownModifier('keyboardStep');
export const m$thumbSize = /* @__PURE__ */ ownModifier('thumbSize');
export const m$fillTint = /* @__PURE__ */ ownModifier('fillTint');
export const m$thumbTint = /* @__PURE__ */ ownModifier('thumbTint');
export const m$showsValue = /* @__PURE__ */ ownModifier('showsValue');
export const m$onCommit = /* @__PURE__ */ ownModifier('onCommit');
export const m$valueFormat = /* @__PURE__ */ ownModifier('valueFormat');
export const m$colorScale = /* @__PURE__ */ ownModifier('colorScale');
export const m$groupPosition = /* @__PURE__ */ ownModifier('groupPosition');
// A rating's own (`rating.ts`): how its count is written, its stars' edge, their paint and the count's, and what the stars fill to.
export const m$countStyle = /* @__PURE__ */ ownModifier('countStyle');
export const m$starSize = /* @__PURE__ */ ownModifier('starSize');
export const m$starTint = /* @__PURE__ */ ownModifier('starTint');
export const m$countTint = /* @__PURE__ */ ownModifier('countTint');
export const m$fillValue = /* @__PURE__ */ ownModifier('fillValue');
// A stack's wash under the pointer, or while it is told to (`nodes.ts`).
export const m$hoverHighlight = /* @__PURE__ */ ownModifier('hoverHighlight');
export const m$mediaFit = /* @__PURE__ */ ownModifier('mediaFit');
export const m$tail = /* @__PURE__ */ ownModifier('tail');
export const m$metaOverlay = /* @__PURE__ */ ownModifier('metaOverlay');
export const m$senderTint = /* @__PURE__ */ ownModifier('senderTint');
export const m$streaming = /* @__PURE__ */ ownModifier('streaming');
export const m$onLinkPress = /* @__PURE__ */ ownModifier('onLinkPress');
export const m$codeBlock = /* @__PURE__ */ ownModifier('codeBlock');
export const m$radius = /* @__PURE__ */ ownModifier('radius');
export const m$elevation = /* @__PURE__ */ ownModifier('elevation');
export const m$outline = /* @__PURE__ */ ownModifier('outline');
/** `.clipped()`: what overflows the view's box is cut (a card's own clipping where the node takes it). */
export function m$clipped(node: Node, on: Value<boolean> = true): BloomElement {
  const e = element(node);
  if (ownCall(e.$control ?? e, 'clipped', [on]) || selfClipping(e)) return e;
  // A toolbar can wrap the list before this modifier reaches it. Keep
  // a bounded pane's own scroll and a document's sticky toolbar intact.
  if (
    e.classList.contains('bl-top-toolbar-screen') ||
    e.classList.contains('bl-bottom-toolbar-screen')
  ) {
    bind(on, (clip) => e.toggleAttribute('data-bl-clip', !!clip));
    return e;
  }
  bind(on, (clip) => {
    e.style.overflow = clip ? 'hidden' : '';
  });
  return e;
}
export const m$axis = /* @__PURE__ */ ownModifier('axis');
export const m$contentFit = /* @__PURE__ */ ownModifier('contentFit');
// A video's own (`video.ts`).
export const m$muted = /* @__PURE__ */ ownModifier('muted');
export const m$loops = /* @__PURE__ */ ownModifier('loops');
export const m$autoplay = /* @__PURE__ */ ownModifier('autoplay');
// A Lottie's own (`lottie.ts`): again and again from the start, and how fast (`.autoplay`, `.paused` and `.fallback` are shared).
export const m$loop = /* @__PURE__ */ ownModifier('loop');
export const m$speed = /* @__PURE__ */ ownModifier('speed');
export const m$videoGravity = /* @__PURE__ */ ownModifier('videoGravity');
export const m$controls = /* @__PURE__ */ ownModifier('controls');
export const m$nativeControls = /* @__PURE__ */ ownModifier('nativeControls');
export const m$allowsPictureInPicture = /* @__PURE__ */ ownModifier('allowsPictureInPicture');
/** `.startsPictureInPictureAutomatically(on)`: it floats on its own as the reader leaves while it plays (`autopictureinpicture`). */
export const m$startsPictureInPictureAutomatically = /* @__PURE__ */ ownModifier(
  'startsPictureInPictureAutomatically',
);
/** `.onPreviousVideo { … }` and `.onNextVideo { … }`: the picture-in-picture window's previous and next (the media session's tracks). */
export const m$onPreviousVideo = /* @__PURE__ */ ownModifier('onPreviousVideo');
export const m$onNextVideo = /* @__PURE__ */ ownModifier('onNextVideo');
export const m$poster = /* @__PURE__ */ ownModifier('poster');
/** `.onTimeUpdate { seconds in … }`: the video's position as it plays; `.onEnded { … }`: it played to its end. */
export const m$onTimeUpdate = /* @__PURE__ */ ownModifier('onTimeUpdate');
export const m$onEnded = /* @__PURE__ */ ownModifier('onEnded');
/** `.chapters([VideoChapter(title:start:), …])`: a video's chapters (its bar's segments, the chapter pill); `.autoplayNext($on)`: the controls' autoplay switch. */
export const m$chapters = /* @__PURE__ */ ownModifier('chapters');
export const m$autoplayNext = /* @__PURE__ */ ownModifier('autoplayNext');
/** `.upNext(VideoUpNext(title:poster:))`: the next video offered at the end; `.onAutoplayNext { … }`: its countdown ended (go there). */
export const m$upNext = /* @__PURE__ */ ownModifier('upNext');
export const m$onAutoplayNext = /* @__PURE__ */ ownModifier('onAutoplayNext');
/** `.captions([VideoCaption(url:lang:label:)])`: a video's caption tracks (WebVTT), offered by the controls' captions button and menu. */
export const m$captions = /* @__PURE__ */ ownModifier('captions');
/** `.onCaption { text in … }`: the app draws the captions; the words of the cue showing (of the reader's language, else the first track). */
export const m$onCaption = /* @__PURE__ */ ownModifier('onCaption');
/** `.endScreen([VideoUpNext(…)])`: the suggestions a video's controls offer at its end when no next video counts down. */
export const m$endScreen = /* @__PURE__ */ ownModifier('endScreen');
/** `.onEndScreen { index in … }`: one of the end screen's suggestions pressed, by its place in the list. */
export const m$onEndScreen = /* @__PURE__ */ ownModifier('onEndScreen');
/** `.playerActions([VideoAction(…)])`: the app's actions a video's control bar draws beside play. */
export const m$playerActions = /* @__PURE__ */ ownModifier('playerActions');
/** `.onPlayerAction { index in … }`: one of the player's actions pressed, by its place in the list. */
export const m$onPlayerAction = /* @__PURE__ */ ownModifier('onPlayerAction');
/** `.playerShelf { … }`: what a TV's paused player shows under its chrome (the app's views). */
export const m$playerShelf = /* @__PURE__ */ ownModifier('playerShelf');
/** `.skipRanges([VideoSkipRange(start:end:label:)])`: the stretches a video's controls offer to skip while the playhead is in one. */
export const m$skipRanges = /* @__PURE__ */ ownModifier('skipRanges');
/** `.hoverPreview(delay)`: a card's preview, played muted and at its lightest while a pointer rests on it (`video-preview.ts`). */
export const m$hoverPreview = /* @__PURE__ */ ownModifier('hoverPreview');
/** `.playerAuthorCard { … }`: the card a TV player's author opens (the app's views). */
export const m$playerAuthorCard = /* @__PURE__ */ ownModifier('playerAuthorCard');
/** `.startAt(seconds)`: where the video starts (a link to 1:23, a timestamp in a description); a new value moves it there. */
export const m$startAt = /* @__PURE__ */ ownModifier('startAt');
/** `.audioLanguage(tag)`: the language the reader hears by default on a playlist with more than one audio rendition (BCP 47, the app's UI language). */
export const m$audioLanguage = /* @__PURE__ */ ownModifier('audioLanguage');
/** `.nowPlaying(VideoNowPlaying(title:artist:artwork:))`: what the system's media controls say plays while the video does. */
export const m$nowPlaying = /* @__PURE__ */ ownModifier('nowPlaying');
// A gallery's own (`gallery.ts`): the page it shows, its indicator and its pictures' corner.
export const m$page = /* @__PURE__ */ ownModifier('page');
export const m$pageIndicator = /* @__PURE__ */ ownModifier('pageIndicator');
export const m$mediaCorner = /* @__PURE__ */ ownModifier('mediaCorner');
// A segmented control's own (`segmented.ts`): announced as tabs.
export const m$tabs = /* @__PURE__ */ ownModifier('tabs');
// A Deck's own (`deck.ts`).
export const m$panelId = /* @__PURE__ */ ownModifier('panelId');
export const m$panelWidth = /* @__PURE__ */ ownModifier('panelWidth');
export const m$resizeRange = /* @__PURE__ */ ownModifier('resizeRange');
export const m$deckActive = /* @__PURE__ */ ownModifier('deckActive');
export const m$onResize = /* @__PURE__ */ ownModifier('onResize');
export const m$onMove = /* @__PURE__ */ ownModifier('onMove');
export const m$revealPanel = /* @__PURE__ */ ownModifier('revealPanel');
export const m$panelGrow = /* @__PURE__ */ ownModifier('panelGrow');
export const m$deckGap = /* @__PURE__ */ ownModifier('deckGap');
export const m$deckRadius = /* @__PURE__ */ ownModifier('deckRadius');
export const m$partWeight = /* @__PURE__ */ ownModifier('partWeight');
export const m$onResizePair = /* @__PURE__ */ ownModifier('onResizePair');
// A resize handle's own (`resize-handle.ts`): its drag's start and end, and a keyboard nudge.
export const m$onResizeStart = /* @__PURE__ */ ownModifier('onResizeStart');
export const m$onResizeEnd = /* @__PURE__ */ ownModifier('onResizeEnd');
export const m$onNudge = /* @__PURE__ */ ownModifier('onNudge');
export const m$deckAppearance = /* @__PURE__ */ ownModifier('deckAppearance');
export const m$partTransient = /* @__PURE__ */ ownModifier('partTransient');
export const m$crossFade = /* @__PURE__ */ ownModifier('crossFade');
export const m$onLoad = /* @__PURE__ */ ownModifier('onLoad');
// An image's `.onError { }`, and an error boundary's `.onError { error, info in }` (typed, so its closure's parameters are).
export const m$onError: {
  (
    node: Node,
    handler: (error: Error, info: ErrorBoundaryContext['errorInfo']) => void,
  ): BloomElement;
  (node: Node, ...args: unknown[]): BloomElement;
} = /* @__PURE__ */ ownModifier('onError');
// A command palette's own (`Command`, `CommandItem`: `command.ts`); `.subtitle` is `m$subtitle`'s, which a palette item answers itself.
export const m$keywords = /* @__PURE__ */ ownModifier('keywords');
export const m$shortcut = /* @__PURE__ */ ownModifier('shortcut');
export const m$emptyLabel = /* @__PURE__ */ ownModifier('emptyLabel');
export const m$query = /* @__PURE__ */ ownModifier('query');
export const m$filter = /* @__PURE__ */ ownModifier('filter');
// A menu's own (`Menu`, `Item`, `Section`).
export const m$icon = /* @__PURE__ */ ownModifier('icon');
export const m$iconSize = /* @__PURE__ */ ownModifier('iconSize');
export const m$iconForeground = /* @__PURE__ */ ownModifier('iconForeground');
export const m$destructive = /* @__PURE__ */ ownModifier('destructive');
export const m$checked = /* @__PURE__ */ ownModifier('checked');
// A menu row's picture in its glyph's place (`Item(…).avatar(DestinationAvatar(…), .squircle)`).
export const m$avatar = /* @__PURE__ */ ownModifier('avatar');
export const m$keepOpen = /* @__PURE__ */ ownModifier('keepOpen');
export const m$tag = /* @__PURE__ */ ownModifier('tag');
export const m$action = /* @__PURE__ */ ownModifier('action');
// A bottom bar's fold driven by the app (`bottom-bar.ts`), and a dialog's room from the window's sides and its tallest (`nodes.ts`).
export const m$minimize = /* @__PURE__ */ ownModifier('minimize');
// A bottom bar at a panel's foot that draws only the declared reply (`bottom-bar.ts`).
export const m$inPanel = /* @__PURE__ */ ownModifier('inPanel');
export const m$sideGutter = /* @__PURE__ */ ownModifier('sideGutter');
export const m$maxHeightRatio = /* @__PURE__ */ ownModifier('maxHeightRatio');
// Where a dialog presents, from each breakpoint up (`nodes.ts`, `dialog-placement.ts`).
export const m$presentAt = /* @__PURE__ */ ownModifier('presentAt');

/**
 * `.dialog($open, Dialog(…))`: the dialog presented from the view while the binding holds, as `Dialog(…).presented($open)` beside it is.
 * The view keeps its place and nothing is added to the flow: the dialog's place (its theme, its writing direction) is the view's.
 */
export function m$dialog(
  node: Node,
  presented: readonly [Value<boolean>, (open: boolean) => unknown] | Value<boolean>,
  dialog: Node,
): Node {
  if (!(dialog instanceof HTMLElement)) return node;
  const binding = Array.isArray(presented)
    ? (presented as readonly [Value<boolean>, (open: boolean) => unknown])
    : ([presented as Value<boolean>, () => undefined] as const);
  (dialog as DialogAnchor).$source = node instanceof HTMLElement ? node : undefined;
  ownCall(dialog as BloomElement, 'presented', [binding]);
  return node;
}
// A bottom sheet's widest (`sheet.ts`) and its gesture mode.
export const m$maxWidth = /* @__PURE__ */ ownModifier('maxWidth');
export const m$manualActivation = /* @__PURE__ */ ownModifier('manualActivation');
// The heights a bottom sheet rests at, and the one it rests at both ways (`sheet.ts`, `sheet-detents.ts`).
export const m$presentationDetents = /* @__PURE__ */ ownModifier('presentationDetents');
export const m$selection = /* @__PURE__ */ ownModifier('selection');
export const m$menuStyle = /* @__PURE__ */ ownModifier('menuStyle');
export const m$menuWidth = /* @__PURE__ */ ownModifier('menuWidth');
export const m$message = /* @__PURE__ */ ownModifier('message');
// An error boundary's own (`error-boundary.ts`).
export const m$retryLabel = /* @__PURE__ */ ownModifier('retryLabel');
export const m$resetKey = /* @__PURE__ */ ownModifier('resetKey');
export const m$fallback: (
  node: Node,
  fallback: Child | ((context: ErrorBoundaryContext) => Child),
) => BloomElement = /* @__PURE__ */ ownModifier('fallback');
export const m$buttons = /* @__PURE__ */ ownModifier('buttons');

// A text field's and a search's own (`TextField`, `SecureField`, `Search`).
export const m$layout = /* @__PURE__ */ ownModifier('layout');
export const m$expandOnFocus = /* @__PURE__ */ ownModifier('expandOnFocus');
export const m$autoGrow = /* @__PURE__ */ ownModifier('autoGrow');
export const m$maxLines = /* @__PURE__ */ ownModifier('maxLines');
export const m$rows = /* @__PURE__ */ ownModifier('rows');
export const m$autoResize = /* @__PURE__ */ ownModifier('autoResize');
export const m$multiline = /* @__PURE__ */ ownModifier('multiline');
export const m$placeholder = /* @__PURE__ */ ownModifier('placeholder');
export const m$invalid = /* @__PURE__ */ ownModifier('invalid');
/** `.divider()` and `.flush()`: an `InputGroupAddon`'s hairline on its inner edge, and its reach to the shell's edge. */
export const m$divider = /* @__PURE__ */ ownModifier('divider');
export const m$flush = /* @__PURE__ */ ownModifier('flush');
export const m$revealable = /* @__PURE__ */ ownModifier('revealable');
export const m$floatingLabel = /* @__PURE__ */ ownModifier('floatingLabel');
export const m$prefix = /* @__PURE__ */ ownModifier('prefix');
export const m$suffix = /* @__PURE__ */ ownModifier('suffix');
export const m$trailingIcon = /* @__PURE__ */ ownModifier('trailingIcon');
// A phone number's own (`PhoneInput`): its country binding, the choosable countries, the title's asterisk and info glyph.
export const m$country = /* @__PURE__ */ ownModifier('country');
export const m$countries = /* @__PURE__ */ ownModifier('countries');
export const m$required = /* @__PURE__ */ ownModifier('required');
// A field's own (`forms.ts`: `Field`): its error under the control, and a label that names a group of controls.
export const m$error = /* @__PURE__ */ ownModifier('error');
export const m$multiple = /* @__PURE__ */ ownModifier('multiple');
// A table's and its columns' and cells' own (`table.ts`): the narrowest width, a column's width, share and sort.
export const m$minWidth = /* @__PURE__ */ ownModifier('minWidth');
export const m$width = /* @__PURE__ */ ownModifier('width');
export const m$share = /* @__PURE__ */ ownModifier('share');
// A table column's: the table width it drops out under (`table.ts`).
export const m$hiddenBelow = /* @__PURE__ */ ownModifier('hiddenBelow');
export const m$sort = /* @__PURE__ */ ownModifier('sort');
// A breadcrumb's own (`breadcrumb.ts`): its trail folded into a menu when too long, what sits between its items, and an item's
// menu of related pages.
export const m$collapses = /* @__PURE__ */ ownModifier('collapses');
export const m$separatorView = /* @__PURE__ */ ownModifier('separatorView');
export const m$hoverMenu = /* @__PURE__ */ ownModifier('hoverMenu');
export const m$showsInfo = /* @__PURE__ */ ownModifier('showsInfo');
export const m$keyboard = /* @__PURE__ */ ownModifier('keyboard');
export const m$inputMode = /* @__PURE__ */ ownModifier('inputMode');
export const m$autocapitalize = /* @__PURE__ */ ownModifier('autocapitalize');
export const m$autocorrect = /* @__PURE__ */ ownModifier('autocorrect');
export const m$contentType = /* @__PURE__ */ ownModifier('contentType');
export const m$textContentType = /* @__PURE__ */ ownModifier('textContentType');
export const m$submitLabel = /* @__PURE__ */ ownModifier('submitLabel');
export const m$onSubmit = /* @__PURE__ */ ownModifier('onSubmit');
export const m$autoFocus = /* @__PURE__ */ ownModifier('autoFocus');
export const m$focusWhenPresented = /* @__PURE__ */ ownModifier('focusWhenPresented');
export const m$maxLength = /* @__PURE__ */ ownModifier('maxLength');
/**
 * `.focused($on)`: a field's own (its input's focus, `text-field.ts`); on any other view the keyboard's focus on it or inside it, both
 * ways (`focus.ts`'s `focusedBinding`).
 */
export function m$focused(node: Node, binding: FocusBinding): BloomElement {
  const e = element(node);
  const control = e.$control ?? e;
  stopInherited(control, 'focused');
  if (!ownCall(control, 'focused', [binding])) focusedBinding(e, binding);
  return e;
}
/** `.caret($at)`: the caret's UTF-16 offset in a text field or editor, both ways. */
export const m$caret = /* @__PURE__ */ ownModifier('caret');
/** `.onKeyCommand { key in … }`: ArrowUp, ArrowDown, Enter, Tab and Escape before their default; `true` takes the key. */
export const m$onKeyCommand = /* @__PURE__ */ ownModifier('onKeyCommand');
export const m$editable = /* @__PURE__ */ ownModifier('editable');
export const m$onClearText = /* @__PURE__ */ ownModifier('onClearText');

export const m$navOpen = /* @__PURE__ */ ownModifier('navOpen');

/** The room kept between the caret and a bottom toolbar over the content. */
const CARET_CLEARANCE = 8;

/** The element whose scroll moves `node`: its nearest scrolling ancestor, else the document's. */
function scrollerOf(node: Element): Element | null {
  for (let e = node.parentElement; e; e = e.parentElement) {
    const overflow = getComputedStyle(e).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && e.scrollHeight > e.clientHeight) return e;
  }
  return node.ownerDocument.scrollingElement;
}

/**
 * The caret of a field or editor in `viewport` stays above `toolbar` (a composer's bar, sticky over the content in the document's flow): typing at the foot of a
 * long text scrolls the content up until the caret line clears the bar by `CARET_CLEARANCE`, as the original's KeyboardAvoidingView kept the line above its
 * footer. The browser's own reveal keeps the caret in the window only, under the bar. Nothing scrolls for a caret elsewhere, or one already clear.
 */
export function keepCaretClear(viewport: HTMLElement, toolbar: HTMLElement): () => void {
  const doc = viewport.ownerDocument;
  const reveal = () => {
    const bottom = caretBottom(doc, viewport);
    if (bottom === null) return;
    const bar = toolbar.getBoundingClientRect();
    if (bar.height === 0) return;
    const over = bottom.y + CARET_CLEARANCE - bar.top;
    if (over > 0) scrollerOf(bottom.owner)?.scrollBy({ top: over });
  };
  const changed = () => requestAnimationFrame(reveal);
  doc.addEventListener('selectionchange', changed);
  const stop = () => doc.removeEventListener('selectionchange', changed);
  onCleanup(stop);
  return stop;
}

/** The foot of the caret line of the field or editor in `viewport` that has it, in the window's coordinates; none for a caret elsewhere or a selection. */
function caretBottom(doc: Document, viewport: HTMLElement): { owner: Element; y: number } | null {
  const field = doc.activeElement;
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
    if (!viewport.contains(field) || field.selectionStart !== field.selectionEnd) return null;
    return { owner: field, y: fieldCaretBottom(field) };
  }
  const selection = doc.getSelection?.();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;
  const at = selection.focusNode;
  const owner = at && (at.nodeType === 1 ? (at as Element) : at.parentElement);
  if (!owner || !viewport.contains(owner) || !owner.closest('[contenteditable="true"]'))
    return null;
  const range = selection.getRangeAt(0);
  const rects = range.getClientRects?.();
  const caret =
    rects && rects.length > 0 ? rects[rects.length - 1]! : range.getBoundingClientRect();
  // An empty line has no rect: its block's foot stands for it.
  return { owner, y: caret.height > 0 ? caret.bottom : owner.getBoundingClientRect().bottom };
}

/**
 * The foot of a text field's caret line: a field draws its caret where no Range can reach, so the text up to the caret is laid out in a copy of the field's box
 * (its font, width, padding and wrapping) and the line the copy ends on is the caret's. A single-line field's caret line is the field.
 */
function fieldCaretBottom(field: HTMLTextAreaElement | HTMLInputElement): number {
  const box = field.getBoundingClientRect();
  if (field instanceof HTMLInputElement) return box.bottom;
  const style = getComputedStyle(field);
  const copy = field.ownerDocument.createElement('div');
  for (const name of [
    'font',
    'letterSpacing',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'boxSizing',
    'tabSize',
    'textIndent',
    'wordSpacing',
  ] as const) {
    copy.style[name] = style[name];
  }
  copy.style.cssText += `;position:fixed;visibility:hidden;inset-block-start:0;inset-inline-start:0;white-space:pre-wrap;overflow-wrap:break-word;inline-size:${box.width}px`;
  copy.textContent = field.value.slice(0, field.selectionEnd ?? field.value.length);
  const mark = field.ownerDocument.createElement('span');
  mark.textContent = '\u200b';
  copy.appendChild(mark);
  field.ownerDocument.body.appendChild(copy);
  const foot = mark.offsetTop + mark.offsetHeight;
  copy.remove();
  return Math.min(box.bottom, box.top + foot - field.scrollTop);
}

/**
 * `.bottomToolbar(view, options)`: the screen's own bar (a compose screen's Publish row) at the foot of the panel holding its scrolling
 * viewport. It is always in the tabs' place (`docs/toolbar-contract.md` §10): while the screen is in front the app's one bottom toolbar goes
 * (`.hidden`), unless `{ tabs: true }` keeps the tabs under it (a chat's composer over its tab bar); a mode a view inside declares
 * (`.reply(…)`) is the screen's still. A panel's bar (`scope: "panel"`, the shell's footer) belongs to no screen and asks nothing of the
 * toolbar. Either steps aside with the toolbar (`data-bottom-toolbar-aside`, `nodes.css`) while what it holds declares `.hidden` (a
 * full-screen route): a screen's own bar for a view inside it (an app's foot bar around every screen), never for its own chain's `.hidden`
 * (a compose screen's beside its Publish row); a panel's for the screen in front of the app (or a full-screen presentation up). An app
 * keeps no list of such routes.
 */
export function m$bottomToolbar(
  node: Node,
  content: Child | (() => Child),
  options?: Value<{
    placement?: string;
    keyboard?: string;
    scrollEdge?: string;
    foot?: string;
    scope?: string;
    role?: string;
    tabs?: boolean;
  }>,
): BloomElement {
  declareToolbarMode(
    $r(() => {
      const given = $v(options);
      if (given?.scope === 'panel') return undefined;
      return given?.tabs ? OWN_BAR_OVER_TABS : OWN_BAR;
    }),
  );
  const host = el('div', 'bl-bottom-toolbar-screen');
  const viewport = el('div', 'bl-bottom-toolbar-viewport');
  const bottomToolbar = el('div', 'bl-screen-bottom-toolbar');
  insert(viewport, node);
  // A bottom toolbar written as a trailing view builder mounts once, with live children inside.
  insert(
    bottomToolbar,
    typeof content === 'function' && !isGetter<Child | (() => Child)>(content)
      ? content()
      : (content as Child),
  );
  host.append(viewport, bottomToolbar);
  // Steps aside with the toolbar for a full-screen route: a panel's bar for the screen in front of the app (or a full-screen presentation),
  // a screen's own for a view inside it that declares `.hidden`, never for its own chain's (a compose screen's beside its Publish row,
  // which the compiler applies outside the bar, on `host`, whatever the order it is written in).
  const inside = hiddenWithin(viewport);
  effect(() => {
    const aside =
      $v(options)?.scope === 'panel'
        ? fullScreenPresented() || declaresHidden(frontToolbarMode())
        : inside();
    host.toggleAttribute('data-bottom-toolbar-aside', aside);
  });
  measureReadingEdge(bottomToolbar, 'bottom');
  keepCaretClear(viewport, bottomToolbar);
  bind(options, (value) => {
    host.dataset.bottomToolbarPlacement = value?.placement ?? 'inset';
    host.dataset.bottomToolbarScrollEdge = value?.scrollEdge ?? 'auto';
    // `foot: "bleed"`: the toolbar pads its own foot (a banner with its own safe-area padding, as Android's host does), so the host adds none of its own.
    if (value?.foot === 'bleed') host.dataset.bottomToolbarFoot = 'bleed';
    else delete host.dataset.bottomToolbarFoot;
    // `scope: "panel"`: the toolbar belongs to a panel of the shell around its whole stack of screens, not to one screen: in the document it is as sticky as a screen's own.
    if (value?.scope === 'panel') host.dataset.bottomToolbarScope = 'panel';
    else delete host.dataset.bottomToolbarScope;
    // `role: "bar"`: the screen's bottom bar (a band such as a sign-in invitation): it reserves its edge and the page's clearance as the content's inset (`nodes.css`).
    if (value?.role === 'bar') host.dataset.bottomToolbarRole = 'bar';
    else delete host.dataset.bottomToolbarRole;
  });
  return host;
}
