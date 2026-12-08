// `.when(condition) { v in v.… }` on the DOM (spec `variants`): the modifiers inside override the values the chain
// set before it, while the condition holds.
//
// - A breakpoint (`.lg`: the window is at least that wide) is CSS, never a script: the variant's values are written
//   as custom properties on the element (`--bl-v-lg-width: 260px`) with a class that names each (`bl-v-lg-width`),
//   and the stylesheet has one rule per breakpoint and property, in a media query, `!important` so it outranks
//   the chain's own inline value (`nodes.css` has none of these: `variantRules` in `scripts/dom/generate.ts`
//   writes them, each in a `/*needs:bl-v-lg-width*/` part a page keeps only when its bundle names the class).
//   The browser decides when it holds, nothing reads the window.
// - A state of the element itself (`.hovered`, `.focused`, `.pressed`) or of the scheme (`.dark`) is the same, with the
//   state's selector in place of the media query (`:hover` under `(hover: hover)`, `:focus-visible`, `:active`; the
//   scheme's own roots, as the theme's paints use them): `--bl-v-hovered-background-color`, `bl-v-hovered-background-color`.
// - The app's own boolean (`when(isActive) { v in … }`) and `web` are known as the view renders: the values are the
//   element's own while it holds (a getter is followed), and the element's own again when it stops.
// - `native`, `ios` and `android` never hold on the web.
//
// What a variant can change is the spec's list (`variants.modifiers`), and the DOM draws the layout and paint ones
// a shell needs: `hidden`, `frame`, `padding`, `margin`, `spacing` (and each axis), `flex`, `grow`, `shrink`,
// `basis`, `align`, `justify`, `alignSelf`, `wrap`, `axis`, `position`, `zIndex`, `opacity`, `corner`,
// `foreground`, `background` and `ring`. Any other is a runtime warning, not a silent no-op.

import type { BloomElement } from './nodes';
import {
  color,
  distance,
  EDGES,
  FRAME,
  JUSTIFY,
  ALIGN,
  length,
  PINNED,
  px,
  space,
  type Frame,
} from './modifiers';
import { type Node, el, insert } from './core';
import { $v, effect, onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';
import { VARIANT_PROPERTIES } from './variant-properties';

type Css = Record<string, string | undefined>;

/** What a variant's chain (`v.hidden().frame(…)`) records: each modifier as CSS properties. */
class Recorder {
  readonly css: Css = {};

  private edged(property: 'padding' | 'margin', a: unknown, b?: unknown): this {
    const edge = b === undefined ? 'all' : String(a);
    const value = b === undefined ? a : b;
    const len = space(value as string | number);
    for (const side of EDGES[edge] ?? EDGES.all!) this.css[`${property}-${side}`] = len;
    return this;
  }

  /**
   * `v.hidden()` hides the view while the variant holds; `v.hidden(false)` shows it, a view the chain hid
   * (`.hidden().when(.lg) { v in v.hidden(false) }`, a sidebar from `lg`): as the flex box every stack is.
   */
  hidden(value: Value<boolean> = true): this {
    this.css.display = $v(value) ? 'none' : 'flex';
    return this;
  }

  frame(a: Frame | string | number, b?: string | number): this {
    if (typeof a !== 'object' || a === null) {
      this.css.width = length(a);
      if (b !== undefined) this.css.height = length(b);
      return this;
    }
    for (const [k, v] of Object.entries(a)) {
      const prop = FRAME[k as keyof Frame];
      if (prop) this.css[prop] = length(v);
    }
    return this;
  }

  padding(a: unknown, b?: unknown): this {
    return this.edged('padding', a, b);
  }

  margin(a: unknown, b?: unknown): this {
    return this.edged('margin', a, b);
  }

  spacing(v: string | number): this {
    this.css.gap = space(v);
    return this;
  }

  horizontalSpacing(v: string | number): this {
    this.css['column-gap'] = space(v);
    return this;
  }

  verticalSpacing(v: string | number): this {
    this.css['row-gap'] = space(v);
    return this;
  }

  flex(v: string | number): this {
    const known = tokens.flex[String(v)];
    if (known) {
      this.css['flex-grow'] = String(known[0]);
      if (known[1] != null) this.css['flex-shrink'] = String(known[1]);
      if (known[2] != null) this.css['flex-basis'] = known[2];
    } else this.css.flex = String(v);
    return this;
  }

  grow(v: number | string = 1): this {
    this.css['flex-grow'] = String(v);
    return this;
  }

  shrink(v: number | string = 1): this {
    this.css['flex-shrink'] = String(tokens.shrink[String(v)] ?? v);
    return this;
  }

  basis(v: string | number): this {
    this.css['flex-basis'] = length(v);
    return this;
  }

  align(v: string): this {
    this.css['align-items'] = ALIGN[v] ?? String(tokens.alignment[v] ?? v);
    return this;
  }

  alignSelf(v: string): this {
    this.css['align-self'] = ALIGN[v] ?? String(tokens.alignment[v] ?? v);
    return this;
  }

  justify(v: string): this {
    this.css['justify-content'] = JUSTIFY[v] ?? v;
    return this;
  }

  wrap(v: boolean = true): this {
    this.css['flex-wrap'] = v ? 'wrap' : 'nowrap';
    return this;
  }

  axis(v: string): this {
    this.css['flex-direction'] = v === 'vertical' ? 'column' : 'row';
    return this;
  }

  position(edges: Record<string, string | number>): this {
    this.css.position = 'absolute';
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
      const at = edges[key];
      if (at === undefined) continue;
      for (const side of PINNED[key]!) this.css[side] = distance(at);
    }
    return this;
  }

  zIndex(v: string | number): this {
    this.css['z-index'] = String(typeof v === 'number' ? v : (tokens.zIndex[v] ?? v));
    return this;
  }

  opacity(v: string | number): this {
    this.css.opacity = String(typeof v === 'number' ? v : (tokens.opacity[v] ?? v));
    return this;
  }

  corner(r: string | number): this {
    this.css['border-radius'] =
      r === 'infinite'
        ? 'calc(infinity * 1px)'
        : px(typeof r === 'number' ? r : (tokens.corner[r] ?? r));
    return this;
  }

  foreground(c: string): this {
    this.css.color = color(c);
    return this;
  }

  background(c: string): this {
    this.css['background-color'] = color(c);
    return this;
  }

  /** `v.ring(.primary, .thick)`: the focus ring, a box shadow with no blur (the kit's `0 0 0 2px var(--ring)`) that takes no room. */
  ring(c: string, w: string | number = 'thick'): this {
    const raw = typeof w === 'number' ? w : tokens.borderWidth[w];
    const width = raw === 'hairline' || raw === undefined ? '0.5px' : px(raw);
    this.css['box-shadow'] = `0 0 0 ${width} ${color(c)}`;
    return this;
  }
}

/** The windows a breakpoint is: its min-width in points (`spec.scales.breakpoint`). */
const BREAKPOINT = (name: string): number | undefined => {
  const at = tokens.breakpoint[name];
  return typeof at === 'number' ? at : undefined;
};

/** The conditions that are a state of the element itself or of the scheme: the stylesheet has a selector for each (`variantRules`). */
const STATES: readonly string[] = ['hovered', 'focused', 'pressed', 'dark'];

/** The class and the variable of a breakpoint variant's property (`variantRules` writes the rule). */
const hook = (breakpoint: string, property: string) => `bl-v-${breakpoint}-${property}`;

/**
 * `.when(.lg) { v in v.hidden() }`, `.when(isActive) { v in v.opacity(.half) }`, `.when(.web) { … }`: the values of
 * the variant's chain while the condition holds. `build` is the closure the program wrote: it runs on a recorder, in
 * a computation, so a value that reads state is followed.
 */
export function m$when(
  node: Node,
  condition: Value<string | boolean>,
  build: (v: Recorder) => unknown,
): BloomElement {
  let e: BloomElement;
  // An SVG mark (`SVGIcon`, an icon) is an element of its own too: its colour is set on it (`.foregroundStyle(…)`), so a variant on a wrapper around it
  // would set a colour the mark's own overrides (MentionMark's `.foregroundStyle(.foreground).when(.dark) { v in v.foregroundStyle(.tertiary) }`).
  if (node instanceof HTMLElement || node instanceof SVGElement) e = node as BloomElement;
  else {
    e = el('div', 'bl-v');
    insert(e, node);
  }
  const first = $v(condition);
  const breakpoint = typeof first === 'string' ? BREAKPOINT(first) : undefined;
  const state = typeof first === 'string' && STATES.includes(first);
  if (typeof first === 'string' && breakpoint === undefined && !state) {
    // A platform: known as the view is drawn. `web` is the page; the native ones never hold here.
    if (first !== 'web') return e;
  }
  const media =
    typeof first === 'string' && (breakpoint !== undefined || state) ? first : undefined;
  // What the element had of its own before the variant, to put back when a boolean stops holding.
  const own = new Map<string, string>();
  let written: string[] = [];
  effect(() => {
    const holds = media !== undefined || $v(condition) === true || $v(condition) === 'web';
    const recorder = new Recorder();
    if (holds) build(recorder);
    const next = Object.entries(recorder.css).filter(([, value]) => value !== undefined) as [
      string,
      string,
    ][];
    for (const property of written) {
      if (media !== undefined) {
        e.style.removeProperty(`--${hook(media, property)}`);
        e.classList.remove(hook(media, property));
      } else if (!next.some(([p]) => p === property)) {
        e.style.setProperty(property, own.get(property) ?? '');
        if (!own.get(property)) e.style.removeProperty(property);
      }
    }
    written = next.map(([property]) => property);
    for (const [property, value] of next) {
      if (media !== undefined) {
        if (!VARIANT_PROPERTIES.includes(property) && globalThis.console)
          console.warn(`Bloom DOM: .when(.${media}) cannot change ${property}`);
        e.style.setProperty(`--${hook(media, property)}`, value);
        e.classList.add('bl-when', hook(media, property));
      } else {
        if (!own.has(property)) own.set(property, e.style.getPropertyValue(property));
        e.style.setProperty(property, value);
      }
    }
  });
  onCleanup(() => {
    written = [];
  });
  return e;
}
