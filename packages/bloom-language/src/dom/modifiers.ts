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
import { currentScreen } from './screen';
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

/** A length token (`full`, `1/2`), a space token, a number (points), or a CSS length as written. */
export function length(v: string | number | null | undefined): string | undefined {
  if (v == null) return undefined;
  if (typeof v === 'number') return `${v}px`;
  const t = tokens.length[v];
  if (t !== undefined) return String(t);
  return space(v);
}

function color(v: string | null | undefined): string | undefined {
  if (v == null) return undefined;
  // The fill of the surface the view is on (`useSurfaceFill()`), else the page's.
  if (v === 'surfaceFill') return 'var(--bloom-surface, var(--background))';
  // A role at an opacity (`primary/10`): the role mixed with transparent in oklab, as the React
  // path's ink is (`style.ts`'s `webInk`).
  const slash = v.indexOf('/');
  if (slash > 0) {
    const base = color(v.slice(0, slash));
    const at = Number(tokens.opacity[v.slice(slash + 1)] ?? Number(v.slice(slash + 1)) / 100);
    if (base !== undefined && Number.isFinite(at)) {
      return `color-mix(in oklab, ${base} ${Number((at * 100).toFixed(4))}%, transparent)`;
    }
  }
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

/** The sides `.safeAreaPadding(edge)` pads (`style.ts`'s `SAFE_AREA_BITS`). */
const SAFE_AREA_SIDES: Record<string, readonly string[]> = {
  all: ['top', 'bottom', 'left', 'right'],
  top: ['top'],
  bottom: ['bottom'],
  horizontal: ['left', 'right'],
  vertical: ['top', 'bottom'],
  left: ['left'],
  right: ['right'],
};

/**
 * `.safeAreaPadding(.bottom)`: the device's safe-area inset on each side it names
 * (`env(safe-area-inset-*)`, what react-native-safe-area-context reads on the web), as
 * `SafeAreaPadded` pads: a top or bottom inset adds to the view's own padding there, a left or
 * right one is the padding. After a paint it is outside it, as a padding is. The content's safe
 * area (`.safeAreaPadding(edge, .content)`) is the device's on a page the DOM draws: no frame
 * around the page takes any of it.
 */
export function m$safeAreaPadding(node: Node, edge: string = 'all'): BloomElement {
  let e = element(node);
  if (e.$painted) {
    const outer: BloomElement = el('div', 'bl-v');
    outer.appendChild(e);
    outer.$control = e.$control ?? e;
    e = outer;
  }
  for (const side of SAFE_AREA_SIDES[edge] ?? SAFE_AREA_SIDES.all!) {
    const inset = `env(safe-area-inset-${side}, 0px)`;
    const own =
      side === 'top' || side === 'bottom' ? e.style.getPropertyValue(`padding-${side}`) : '';
    e.style.setProperty(`padding-${side}`, own ? `calc(${own} + ${inset})` : inset);
  }
  return e;
}

export function m$margin(node: Node, a: Value<unknown>, b?: Value<unknown>): BloomElement {
  const e = element(node);
  edged('margin', a, b)(e);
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

/**
 * `.corner(.md)`: rounds the view's own paint (its fill and border). It does not clip what is
 * inside it, as on the React path (a `borderRadius`); clipping is `.clipped()`.
 */
export function m$corner(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  // A node whose corner is its own (a circle or a pill skeleton keeps its round) takes it.
  if (ownCall(e, 'corner', [v])) return e;
  bindStyle(e, v, (r) => {
    const t = typeof r === 'number' ? r : tokens.corner[r];
    return { 'border-radius': t === undefined ? String(r) : px(t) };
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
    e.$borderSides = sides;
    const line = e.$borderStyle ?? 'solid';
    return Object.fromEntries(sides.map((s) => [`border-${s}`, `${width} ${line} ${color(cv)}`]));
  });
  return e;
}

/**
 * `.borderStyle(.dashed)`: the line of the view's border, `solid`, `dashed` or `dotted`, in either
 * order with `.border()` (React Native's `borderStyle`). Only the edges `.border()` drew take it:
 * an edge with no width keeps none, as react-native-web's zero widths do.
 */
export function m$borderStyle(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  let last: readonly string[] = [];
  bind(v, (line) => {
    e.$borderStyle = line;
    for (const s of last) e.style.removeProperty(`border-${s}-style`);
    last = e.$borderSides ?? [];
    for (const s of last) e.style.setProperty(`border-${s}-style`, line);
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
  if (ownCall(e, 'hidden', [v])) return e;
  bind(v, (h) => {
    e.hidden = !!h;
  });
  return e;
}

// ---- type --------------------------------------------------------------------------

/**
 * A ramp family's type, as Bloom's `Text` sets its `variant` (`tokens.ts`'s `rampStep`): the
 * size and tracking of the family, the big titles in the display face, and its line height at
 * the text's weight. Only `title-3` has a line height of its own per weight (its regular step's,
 * and its medium, semibold and bold steps'), and a text's weight may be set above or below the
 * font: the family hands both down (`--bl-ramp-regular`, `--bl-ramp-weighted`), the step is
 * picked from the weight in scope (`--bl-text-weight`), and a weight set further in picks again
 * (`m$weight`). `.bl-text` reads `--bl-ramp-leading` under a leading of the chain's own.
 */
function rampCss(family: string): Css {
  const steps = tokens.typeRamp[family]!;
  const [size, regular, tracking] = steps.regular!;
  const weighted = steps.medium![1];
  // A ramp weight is a step of its own; light and extrabold are the regular step at that weight.
  const step =
    weighted === regular
      ? px(regular)
      : `calc(${px(regular)} + ${px(weighted - regular)} * clamp(0, (var(--bl-text-weight, 400) - 400) / 100, 1) * clamp(0, (750 - var(--bl-text-weight, 400)) / 50, 1))`;
  return {
    'font-size': px(size),
    '--bl-text-size': px(size),
    'letter-spacing': px(tracking),
    'font-family': tokens.displayRamp.includes(family) ? tokens.fontFace.display : undefined,
    '--bl-ramp-regular': px(regular),
    '--bl-ramp-weighted': px(weighted),
    '--bl-ramp-leading': step,
  };
}

/** A font that is not a ramp family leaves the ramp's line height behind. */
const NO_RAMP: Css = {
  '--bl-ramp-regular': 'initial',
  '--bl-ramp-weighted': 'initial',
  '--bl-ramp-leading': 'initial',
};

/**
 * `.font(.md)` (a size), `.font("14")`, `.font(.headline)` (a family of Bloom's type ramp,
 * `rampCss`), `.font(.mono)` (a face). Its own type, and the type a text inside it takes
 * (`--bl-text-size` and the ramp's line height, which `.bl-text` reads; the face and tracking
 * inherit): a stack's reaches its texts, as the React path's environment hands it down, and a
 * text's own wins.
 */
export function m$font(node: Node, v: Value<string | number>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (f) => {
    if (typeof f === 'string' && f in tokens.fontFace) return { 'font-family': tokens.fontFace[f] };
    if (typeof f === 'string' && f in tokens.typeRamp) return rampCss(f);
    const t =
      typeof f === 'number'
        ? f
        : (tokens.fontSize[f] ?? (/^\d+(\.\d+)?$/.test(f) ? Number(f) : undefined));
    const size = t === undefined ? undefined : px(t);
    return { 'font-size': size, '--bl-text-size': size, ...NO_RAMP };
  });
  return e;
}

/** The ramp steps a weight picks: its own (medium to bold), or the regular one (`rampStep`). */
const RAMP_WEIGHTS = new Set(['medium', 'semibold', 'bold']);

/**
 * `.weight(.bold)`: its own, and its texts'. Under a ramp family, the family's step at this
 * weight (`rampCss`).
 */
export function m$weight(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (w) => {
    const weight = String(tokens.weight[w] ?? w);
    return {
      'font-weight': weight,
      '--bl-text-weight': weight,
      '--bl-ramp-leading': `var(${RAMP_WEIGHTS.has(w) ? '--bl-ramp-weighted' : '--bl-ramp-regular'})`,
    };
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

/**
 * `.textAlign(.center)`: how a text's lines align. `start` and `end` follow the reading direction;
 * `left` and `right` are the page's, as React Native's own are on the web.
 */
export function m$textAlign(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (a) => ({ 'text-align': a }));
  return e;
}

/** `.monospacedDigit()`: figures of one width (CSS's `tabular-nums`), as React Native's `fontVariant`. */
export function m$monospacedDigit(node: Node): BloomElement {
  const e = element(node);
  e.style.fontVariantNumeric = 'tabular-nums';
  return e;
}

// ---- interaction and accessibility --------------------------------------------------

const FOCUSABLE = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA']);

/**
 * `.hitSlop(.lg)`: how far outside its bounds a press still lands. React Native for Web does not
 * extend a pressable's area (it drops `hitSlop`), so the DOM draws nothing for it either.
 */
export function m$hitSlop(node: Node, _edge?: Value<unknown>, _value?: Value<unknown>): BloomElement {
  return element(node);
}

/**
 * `.cursor(.pointer)`: the pointer's shape over the view (CSS's `cursor`). A pressable already
 * shows `pointer` (`.bl-pressable`); this is for any other shape, or any other view.
 */
export function m$cursor(node: Node, v: Value<string>): BloomElement {
  const e = element(node);
  bindStyle(e, v, (c) => ({ cursor: c }));
  return e;
}

/**
 * `.pressFade("70")`: the view fades while pressed, as react-native-web's `TouchableOpacity` fades
 * it: to the opacity (0.2 without one) over 150 ms on a pointer, at once on a key, and back over
 * 250 ms on release. Its own `.opacity()`, if any, is what it comes back to.
 */
export function m$pressFade(node: Node, v?: Value<string | number>): BloomElement {
  const e = element(node);
  style(e, {
    'transition-property': 'opacity',
    'transition-duration': '0.15s',
    'user-select': 'none',
    'touch-action': 'manipulation',
  });
  let pressed = false;
  let rest = '';
  const to = (opacity: string | null, seconds: number) => {
    e.style.setProperty('transition-duration', `${seconds}s`);
    if (opacity === null) {
      if (rest) e.style.setProperty('opacity', rest);
      else e.style.removeProperty('opacity');
    } else e.style.setProperty('opacity', opacity);
  };
  const start = (seconds: number) => {
    if (pressed || e.getAttribute('aria-disabled') === 'true') return;
    pressed = true;
    rest = e.style.getPropertyValue('opacity');
    const o = $v(v) ?? 0.2;
    to(String(typeof o === 'number' ? o : (tokens.opacity[o] ?? o)), seconds);
  };
  const end = () => {
    if (!pressed) return;
    pressed = false;
    to(null, 0.25);
  };
  e.addEventListener('pointerdown', (event) => {
    if (event.button === 0) start(0.15);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) e.addEventListener(type, end);
  e.addEventListener('keydown', (event) => {
    if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) start(0);
  });
  e.addEventListener('keyup', end);
  e.addEventListener('blur', end);
  return e;
}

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
function ownModifier(name: string, screen = false) {
  return (node: Node, ...args: unknown[]): BloomElement => {
    const e = element(node);
    const control = e.$control ?? e;
    stopInherited(control, name);
    if (ownCall(control, name, args)) return e;
    // A node with no `.title` (`.header`) of its own declares the screen's (`screen.ts`).
    const declared = screen ? currentScreen() : undefined;
    if (declared) declared.set(name, args[0] as Value<unknown>);
    else if (globalThis.console) console.warn(`Bloom DOM: .${name}() does nothing on this node`);
    return e;
  };
}

export const m$title = /* @__PURE__ */ ownModifier('title', true);
export const m$description = /* @__PURE__ */ ownModifier('description');
export const m$trailing = /* @__PURE__ */ ownModifier('trailing');
export const m$wrapControl = /* @__PURE__ */ ownModifier('wrapControl');
export const m$size = /* @__PURE__ */ ownModifier('size');
/**
 * `.inverted()` on a `Button`: Bloom's `inverted`, its fill the page's text colour and its label
 * the page's background (`bl-button-inverted`, whose paints the stylesheet keeps only for a page
 * that names it).
 */
export function m$inverted(node: Node, v: Value<boolean> = true): BloomElement {
  const e = element(node);
  const control = e.$control ?? e;
  if (!control.classList.contains('bl-button')) {
    if (globalThis.console) console.warn('Bloom DOM: .inverted() does nothing on this node');
    return e;
  }
  bind(v, (on) => control.classList.toggle('bl-button-inverted', !!on));
  return e;
}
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
/** `.color(…)`: an `EdgeScrim`'s colour. */
export const m$color = /* @__PURE__ */ ownModifier('color');
export const m$shape = /* @__PURE__ */ ownModifier('shape');
export const m$loading = /* @__PURE__ */ ownModifier('loading');
export const m$readOnly = /* @__PURE__ */ ownModifier('readOnly');
export const m$indeterminate = /* @__PURE__ */ ownModifier('indeterminate');
// An empty state's own (`EmptyState`): its picture, its buttons, what goes under them.
export const m$illustration = /* @__PURE__ */ ownModifier('illustration');
export const m$action = /* @__PURE__ */ ownModifier('action');
export const m$secondaryAction = /* @__PURE__ */ ownModifier('secondaryAction');
export const m$caption = /* @__PURE__ */ ownModifier('caption');
export const m$presented = /* @__PURE__ */ ownModifier('presented');
export const m$header = /* @__PURE__ */ ownModifier('header', true);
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
// A shell's own (`AppLayout`, `shell.ts`).
export const m$shellLayout = /* @__PURE__ */ ownModifier('shellLayout');
export const m$shellPresentation = /* @__PURE__ */ ownModifier('shellPresentation');
export const m$drawer = /* @__PURE__ */ ownModifier('drawer');
export const m$gutter = /* @__PURE__ */ ownModifier('gutter');
export const m$panelGap = /* @__PURE__ */ ownModifier('panelGap');
export const m$reserveBottomBarSpace = /* @__PURE__ */ ownModifier('reserveBottomBarSpace');
export const m$bottomBar = /* @__PURE__ */ ownModifier('bottomBar');
export const m$panels = /* @__PURE__ */ ownModifier('panels');
// A panel's own (`Panel`): the compiler takes these only on a panel.
export const m$panelRole = /* @__PURE__ */ ownModifier('panelRole');
export const m$width = /* @__PURE__ */ ownModifier('width');
export const m$minWidth = /* @__PURE__ */ ownModifier('minWidth');
export const m$maxWidth = /* @__PURE__ */ ownModifier('maxWidth');
export const m$sticky = /* @__PURE__ */ ownModifier('sticky');
export const m$hideBelow = /* @__PURE__ */ ownModifier('hideBelow');
export const m$panelAppearance = /* @__PURE__ */ ownModifier('panelAppearance');
export const m$panelChrome = /* @__PURE__ */ ownModifier('panelChrome');
export const m$keepMounted = /* @__PURE__ */ ownModifier('keepMounted');
export const m$footer = /* @__PURE__ */ ownModifier('footer');

// ---- the screen's ---------------------------------------------------------------------

/**
 * A modifier that declares the screen's chrome (`screen.ts`): from any node of the page's view, as
 * SwiftUI's preferences rise, the outer declaration winning; outside a screen it does nothing.
 */
function screenModifier(name: string) {
  return (node: Node, value?: unknown): BloomElement => {
    const e = element(node);
    // A shell's own (`AppLayout.onBack`: the app's Back) is not a screen's.
    if (ownCall(e, name, [value])) return e;
    currentScreen()?.set(name, value as Value<unknown>);
    return e;
  };
}

/** `.screenBackground(role)`: the screen's own fill, over the page's. */
export const m$screenBackground = /* @__PURE__ */ screenModifier('screenBackground');
/** `.onBack(action)`: what the header's Back does; `nil` shows no Back. */
export const m$onBack = /* @__PURE__ */ screenModifier('onBack');
/** `.backLabel(text)`: Back's accessible name. */
export const m$backLabel = /* @__PURE__ */ screenModifier('backLabel');
/** `.expandedPanel(id)`: the shell's panel this page fills the row with (`shell.ts` reads it). */
export const m$expandedPanel = /* @__PURE__ */ screenModifier('expandedPanel');
// A scroll area's own (`ScrollArea`).
export const m$axis = /* @__PURE__ */ ownModifier('axis');
export const m$scrollbar = /* @__PURE__ */ ownModifier('scrollbar');
export const m$contentMargins = /* @__PURE__ */ ownModifier('contentMargins');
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
export const m$editable = /* @__PURE__ */ ownModifier('editable');
export const m$onClearText = /* @__PURE__ */ ownModifier('onClearText');
