// BloomUI's modifiers on the DOM (ADR 0004). `m$name(node, …args)` applies `.name(…)` to the node
// a chain built and returns it (or the element that wraps it). An argument is a value or a getter
// (bound with one computation). Token values come from `spec/language.json`'s scales
// (`tokens.generated.ts`), written through the CSSOM, which a `style-src 'self'` CSP allows; a
// colour role is its theme variable. A node's own modifier (`.size` on a button, `.title` on a
// section) is that element's `$own` handler.

import { bind, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { disable, ownCall, stopInherited } from './environment';
import { $v, type Value } from './reactive';
import * as tokens from './tokens.generated';

type Css = Partial<Record<string, string>>;

/** The element a chain's node is; anything else (a view's nodes, a region) wrapped in one. */
function element(node: Node): BloomElement {
  if (node instanceof HTMLElement) return node as BloomElement;
  const e: BloomElement = el('div', 'bl-v');
  insert(e, node);
  return e;
}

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
  });
}

const px = (v: number | string): string => (typeof v === 'number' ? `${v}px` : v);

/** A space token (`md`), a number (points), or a CSS length as written (`"20px"`). */
function space(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const t = tokens.space[v];
  if (t !== undefined) return px(t);
  return /^\d+(\.\d+)?$/.test(v) ? `${v}px` : v;
}

function length(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const t = tokens.length[v];
  if (t !== undefined) return String(t);
  return space(v);
}

function color(v: string | null | undefined): string | undefined {
  if (v == null) return undefined;
  return tokens.colors[v] ?? v;
}

const ALL: readonly string[] = ['top', 'right', 'bottom', 'left'];
const EDGES: Record<string, readonly string[]> = {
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
    const outer: BloomElement = el('div', 'bl-v');
    outer.appendChild(e);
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

/**
 * `.offset(x:, y:)`: moved from where it is laid out, by a space token or points
 * (`translateX() translateY()`, as the React path's transform); nothing at zero.
 */
export function m$offset(
  node: Node,
  v: Value<{ readonly x?: string | number | null; readonly y?: string | number | null }>,
): BloomElement {
  const e = element(node);
  bindStyle(e, v, ({ x, y }) => {
    const moves = [
      ['translateX', space(x)],
      ['translateY', space(y)],
    ].filter(([, by]) => by !== undefined && parseFloat(by) !== 0);
    return {
      transform: moves.length ? moves.map(([f, by]) => `${f}(${by})`).join(' ') : undefined,
    };
  });
  return e;
}

export function m$spacing(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  // A node whose spacing is its own (an avatar group's row gap) takes it.
  if (ownCall(e, 'spacing', [v])) return e;
  bindStyle(e, v, (s) => ({ gap: space(s) }));
  return e;
}

const ALIGN: Record<string, string> = {
  leading: 'flex-start',
  trailing: 'flex-end',
  top: 'flex-start',
  bottom: 'flex-end',
  firstTextBaseline: 'baseline',
  lastTextBaseline: 'last baseline',
};

export function m$align(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (a) => ({ 'align-items': ALIGN[a] ?? String(tokens.alignment[a] ?? a) }));
  return e;
}

const JUSTIFY: Record<string, string> = {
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

type Frame = Partial<
  Record<'width' | 'height' | 'minWidth' | 'maxWidth' | 'minHeight' | 'maxHeight', string | number>
>;
const FRAME: Record<keyof Frame, string> = {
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
  bindStyle(e, a, (f) => {
    if (typeof f !== 'object' || f === null) {
      const css: Css = { width: length(f) };
      if (b !== undefined) css.height = length($v(b));
      return css;
    }
    const css: Css = {};
    for (const [k, v] of Object.entries(f)) {
      const prop = FRAME[k as keyof Frame];
      if (prop) css[prop] = length(v);
    }
    return css;
  });
  return e;
}

export function m$flex(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (f) => {
    const known = tokens.flex[String(f)];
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
  bindStyle(e, v, (g) => ({ 'flex-grow': String(g) }));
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
  // A node whose foreground is its own (a sparkline's line) takes it.
  if (ownCall(e, 'foreground', [v])) return e;
  bindStyle(e, v, (c) => ({ color: color(c) }));
  return e;
}
export const m$foregroundStyle = m$foreground;

export function m$background(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  e.$painted = true;
  bindStyle(e, v, (c) => ({ 'background-color': color(c) }));
  return e;
}

export function m$corner(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (r) => {
    const t = typeof r === 'number' ? r : tokens.corner[r];
    // A radius written as a number (`.corner("15")`) is points, as `space` reads one.
    const radius = t === undefined ? (space(String(r)) ?? String(r)) : px(t);
    return { 'border-radius': radius, overflow: 'hidden' };
  });
  return e;
}

const BORDER_EDGES: Record<string, readonly string[]> = {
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
    return Object.fromEntries(sides.map((s) => [`border-${s}`, `${width} solid ${color(cv)}`]));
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

export function m$opacity(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (o) => ({
    opacity: String(typeof o === 'number' ? o : (tokens.opacity[o] ?? o)),
  }));
  return e;
}

/**
 * `.clipped()`: what it draws is cut to its bounds, rounded by its corner (SwiftUI's); a corner
 * alone does not clip. `.clipped(false)` lets what overflows show.
 */
export function m$clipped(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  bindStyle(e, v, (on) => ({ overflow: on ? 'hidden' : 'visible' }));
  return e;
}

/** Bloom's one glass material (`.bl-glass` in `nodes.css`). */
export function m$glass(node: Node): BloomElement {
  const e = element(node);
  e.$painted = true;
  e.classList.add('bl-surface', 'bl-material', 'bl-glass');
  return e;
}

export function m$blur(node: Node): BloomElement {
  const e = element(node);
  e.$painted = true;
  e.classList.add('bl-surface', 'bl-material', 'bl-blur');
  return e;
}

export function m$hidden(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  bind(v, (h) => {
    e.hidden = !!h;
  });
  return e;
}

// ---- type --------------------------------------------------------------------------

/**
 * `.font(.md)` (a size), `.font("14")`. Its own size, and the size a text inside it takes
 * (`--bl-text-size`, which `.bl-text` reads): a stack's size reaches its texts, as the React
 * path's environment hands it down, and a text's own wins.
 */
export function m$font(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (f) => {
    const t =
      typeof f === 'number'
        ? f
        : (tokens.fontSize[f] ?? (/^\d+(\.\d+)?$/.test(f) ? Number(f) : undefined));
    const size = t === undefined ? undefined : px(t);
    return { 'font-size': size, '--bl-text-size': size };
  });
  return e;
}

export function m$weight(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (w) => ({ 'font-weight': String(tokens.weight[w] ?? w) }));
  return e;
}

/** A text's alignment as the React path writes it (`style.ts`, `TEXT_ALIGN`). */
const TEXT_ALIGN: Readonly<Record<string, string>> = { start: 'left', end: 'right' };

/** `.textAlign(.center)`: its lines' alignment. */
export function m$textAlign(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (a) => ({ 'text-align': TEXT_ALIGN[a] ?? a }));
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

/**
 * `.tracking(.wide)` (em of the size, Tailwind's `tracking-*`), `.tracking("0.5px")`: its own, and
 * its texts' (`--bl-text-tracking`). An em is resolved where a text reads it, at that text's size,
 * as the React path measures each text's tracking from its own font.
 */
export function m$tracking(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (t) => {
    const em = typeof t === 'string' ? tokens.tracking[t] : undefined;
    const exact = typeof t === 'string' ? tokens.trackingPx[t] : t;
    const tracking =
      em !== undefined ? `${em}em` : exact !== undefined ? px(exact) : String(t);
    return { 'letter-spacing': tracking, '--bl-text-tracking': tracking };
  });
  return e;
}

/** `.lines(n)`: at most `n` lines, the last one ellipsized. */
export function m$lines(node: Node, v: Value<number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (n) =>
    n === 1
      ? {
          overflow: 'hidden',
          'text-overflow': 'ellipsis',
          'white-space': 'nowrap',
          display: 'block',
        }
      : {
          overflow: 'hidden',
          display: '-webkit-box',
          '-webkit-box-orient': 'vertical',
          '-webkit-line-clamp': String(n),
        },
  );
  return e;
}

// ---- interaction and accessibility --------------------------------------------------

const FOCUSABLE = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA']);

/** `.onPress { … }`: a click, and Enter or Space where the element is not a native control. */
export function m$onPress(node: Node, action: (() => unknown) | null | undefined): BloomElement {
  const e = element(node);
  if (ownCall(e, 'onPress', [action]) || !action) return e;
  e.addEventListener('click', (event) => {
    if (e.getAttribute('aria-disabled') === 'true') return;
    // The innermost pressable takes the press, as a native nested press does.
    event.stopPropagation();
    void action();
  });
  if (!FOCUSABLE.has(e.tagName)) {
    e.tabIndex = 0;
    e.classList.add('bl-pressable');
    if (!e.hasAttribute('role')) e.setAttribute('role', 'button');
    e.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || (event.key === ' ' && e.getAttribute('role') !== 'link')) {
        event.preventDefault();
        e.click();
      }
    });
  }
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
  bind(v, (r) => e.setAttribute('role', ROLES[r] ?? r));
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
  bind(v, (h) =>
    h == null ? e.removeAttribute('aria-description') : e.setAttribute('aria-description', h),
  );
  return e;
}

export function m$liveRegion(node: Node, v: Value<string> = 'polite'): BloomElement {
  const e = element(node);
  bind(v, (l) => e.setAttribute('aria-live', l === 'none' ? 'off' : l));
  return e;
}

export function m$testID(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  if (ownCall(e, 'testID', [v])) return e;
  bind(v, (id) => e.setAttribute('data-testid', id));
  return e;
}

/** `.id(k)`: a row's key, which `$each` reads at compile time; on the node, nothing. */
export function m$id<N extends Node>(node: N, _key: unknown): N {
  return node;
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
    if (!ownCall(control, name, args) && globalThis.console) {
      console.warn(`Bloom DOM: .${name}() does nothing on this node`);
    }
    return e;
  };
}

export const m$title = /* @__PURE__ */ ownModifier('title');
export const m$description = /* @__PURE__ */ ownModifier('description');
export const m$trailing = /* @__PURE__ */ ownModifier('trailing');
export const m$wrapControl = /* @__PURE__ */ ownModifier('wrapControl');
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
export const m$shape = /* @__PURE__ */ ownModifier('shape');
export const m$loading = /* @__PURE__ */ ownModifier('loading');
export const m$readOnly = /* @__PURE__ */ ownModifier('readOnly');
export const m$indeterminate = /* @__PURE__ */ ownModifier('indeterminate');
export const m$presented = /* @__PURE__ */ ownModifier('presented');
export const m$header = /* @__PURE__ */ ownModifier('header');
export const m$dismissOnBackdrop = /* @__PURE__ */ ownModifier('dismissOnBackdrop');
export const m$onDismissed = /* @__PURE__ */ ownModifier('onDismissed');
// A menu's own (`Menu`, `Item`, `Section`).
export const m$icon = /* @__PURE__ */ ownModifier('icon');
export const m$iconSize = /* @__PURE__ */ ownModifier('iconSize');
export const m$iconForeground = /* @__PURE__ */ ownModifier('iconForeground');
export const m$destructive = /* @__PURE__ */ ownModifier('destructive');
export const m$checked = /* @__PURE__ */ ownModifier('checked');
export const m$keepOpen = /* @__PURE__ */ ownModifier('keepOpen');
export const m$tag = /* @__PURE__ */ ownModifier('tag');
export const m$selection = /* @__PURE__ */ ownModifier('selection');
export const m$menuStyle = /* @__PURE__ */ ownModifier('menuStyle');
// An avatar's own (`Avatar`).
export const m$cornerRadius = /* @__PURE__ */ ownModifier('cornerRadius');
// An avatar group's own (`AvatarGroup`).
export const m$layout = /* @__PURE__ */ ownModifier('layout');
export const m$max = /* @__PURE__ */ ownModifier('max');
export const m$total = /* @__PURE__ */ ownModifier('total');
export const m$overflow = /* @__PURE__ */ ownModifier('overflow');
export const m$initials = /* @__PURE__ */ ownModifier('initials');
export const m$ringColor = /* @__PURE__ */ ownModifier('ringColor');
export const m$variant = /* @__PURE__ */ ownModifier('variant');
// A sparkline's own (`Sparkline`).
export const m$filled = /* @__PURE__ */ ownModifier('filled');
// A text field's and a search's own (`TextField`, `SecureField`, `Search`).
export const m$placeholder = /* @__PURE__ */ ownModifier('placeholder');
export const m$invalid = /* @__PURE__ */ ownModifier('invalid');
export const m$revealable = /* @__PURE__ */ ownModifier('revealable');
export const m$prefix = /* @__PURE__ */ ownModifier('prefix');
export const m$suffix = /* @__PURE__ */ ownModifier('suffix');
export const m$trailingIcon = /* @__PURE__ */ ownModifier('trailingIcon');
export const m$keyboard = /* @__PURE__ */ ownModifier('keyboard');
export const m$inputMode = /* @__PURE__ */ ownModifier('inputMode');
export const m$autocapitalize = /* @__PURE__ */ ownModifier('autocapitalize');
export const m$autocorrect = /* @__PURE__ */ ownModifier('autocorrect');
export const m$contentType = /* @__PURE__ */ ownModifier('contentType');
export const m$textContentType = /* @__PURE__ */ ownModifier('textContentType');
export const m$submitLabel = /* @__PURE__ */ ownModifier('submitLabel');
export const m$onSubmit = /* @__PURE__ */ ownModifier('onSubmit');
export const m$autoFocus = /* @__PURE__ */ ownModifier('autoFocus');
export const m$maxLength = /* @__PURE__ */ ownModifier('maxLength');
export const m$focused = /* @__PURE__ */ ownModifier('focused');
// A list row's own (`ListItem`).
export const m$supporting = /* @__PURE__ */ ownModifier('supporting');
export const m$supportingLines = /* @__PURE__ */ ownModifier('supportingLines');
export const m$content = /* @__PURE__ */ ownModifier('content');
export const m$footnote = /* @__PURE__ */ ownModifier('footnote');
export const m$density = /* @__PURE__ */ ownModifier('density');
export const m$compactPadding = /* @__PURE__ */ ownModifier('compactPadding');
export const m$active = /* @__PURE__ */ ownModifier('active');
// An action bar's and an action's own (`ActionBar`, `Action`).
export const m$count = /* @__PURE__ */ ownModifier('count');
export const m$countFormat = /* @__PURE__ */ ownModifier('countFormat');
export const m$showZeroCounts = /* @__PURE__ */ ownModifier('showZeroCounts');
// An image's own (`Image`).
export const m$contentFit = /* @__PURE__ */ ownModifier('contentFit');
/**
 * `.aspectRatio(r)`: width over height. An image's own (it may then take its column's width);
 * any other view's box.
 */
export function m$aspectRatio(node: Node, v: Value<number | null | undefined>): BloomElement {
  const e = element(node);
  if (ownCall(e, 'aspectRatio', [v])) return e;
  bindStyle(e, v, (r) => ({ 'aspect-ratio': r == null ? undefined : `${r} / 1` }));
  return e;
}
// A video's own (`Video`), and its election's (`VideoPlayback`'s `.autoplay`).
export const m$muted = /* @__PURE__ */ ownModifier('muted');
export const m$loops = /* @__PURE__ */ ownModifier('loops');
export const m$autoplay = /* @__PURE__ */ ownModifier('autoplay');
export const m$poster = /* @__PURE__ */ ownModifier('poster');
export const m$nativeControls = /* @__PURE__ */ ownModifier('nativeControls');
export const m$controls = /* @__PURE__ */ ownModifier('controls');
export const m$allowsPictureInPicture = /* @__PURE__ */ ownModifier('allowsPictureInPicture');
export const m$videoGravity = /* @__PURE__ */ ownModifier('videoGravity');
// A ZStack's own (`ZStack`).
export const m$alignment = /* @__PURE__ */ ownModifier('alignment');
// A field's own (`Field`).
export const m$error = /* @__PURE__ */ ownModifier('error');
export const m$required = /* @__PURE__ */ ownModifier('required');
export const m$multiple = /* @__PURE__ */ ownModifier('multiple');
export const m$editable = /* @__PURE__ */ ownModifier('editable');
export const m$onClearText = /* @__PURE__ */ ownModifier('onClearText');
