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
// What a variant can change is the spec's list (`variants.modifiers`, generated into `tokens.generated.ts` as
// `variantModifiers`): the recorder's methods are made from that list, each from its entry in `RECORDINGS`, whose
// type names every modifier of it, so a modifier the spec adds is a type error here until the DOM records it, never a
// `v.font is not a function` on a page. One the DOM does not draw on a chain either (`childSpacing`, `shadow`) is
// named as such (`notDrawn`): the compiler refuses it in a web build (B0960), and the runtime warns if it gets one.

import type { BloomElement } from './nodes';
import {
  ALIGN,
  BORDER_EDGES,
  color,
  distance,
  EDGES,
  FRAME,
  type Frame,
  JUSTIFY,
  length,
  PINNED,
  px,
  space,
} from './modifiers';
import { type Node, el, insert } from './core';
import { $v, effect, onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';
import { type VariantModifier, variantModifiers } from './tokens.generated';
import { VARIANT_PROPERTIES } from './variant-properties';

type Css = Record<string, string | undefined>;

/** What a variant's chain (`v.hidden().frame(…)`) records: each modifier as CSS properties, a method per modifier. */
type Recorder = { readonly css: Css } & {
  readonly [M in VariantModifier]: (...args: unknown[]) => Recorder;
};

/** A modifier's recording: what it writes into the recorder for its arguments. */
type Recording = (r: Recorder, ...args: never[]) => void;

/** A modifier of the spec's list the DOM does not draw on a chain either: the compiler refuses it in a web build. */
const notDrawn =
  (name: string): Recording =>
  () => {
    if (globalThis.console) console.warn(`Bloom DOM: .${name}() is not drawn by the DOM renderer`);
  };

const edged = (r: Recorder, property: 'padding' | 'margin', a: unknown, b?: unknown) => {
  const edge = b === undefined ? 'all' : String(a);
  const value = b === undefined ? a : b;
  const len = space(value as string | number);
  for (const side of EDGES[edge] ?? EDGES.all!) r.css[`${property}-${side}`] = len;
};

/** A token's number, or the number a rung spells (`"48"`), or nothing. */
const sized = (table: Readonly<Record<string, string | number>>, v: string | number) =>
  typeof v === 'number' ? v : (table[v] ?? (/^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined));

/** Each modifier of the spec's list as the DOM records it, the chain's own CSS (`modifiers.ts`) as properties. */
const RECORDINGS: { readonly [M in VariantModifier]: Recording } = {
  /**
   * `v.hidden()` hides the view while the variant holds; `v.hidden(false)` shows it, a view the chain hid
   * (`.hidden().when(.lg) { v in v.hidden(false) }`, a sidebar from `lg`): as the flex box every stack is.
   */
  hidden: (r, value: Value<boolean> = true) => {
    r.css.display = $v(value) ? 'none' : 'flex';
  },
  frame: (r, a: Frame | string | number, b?: string | number) => {
    if (typeof a !== 'object' || a === null) {
      r.css.width = length(a);
      if (b !== undefined) r.css.height = length(b);
      return;
    }
    for (const [k, v] of Object.entries(a)) {
      const prop = FRAME[k as keyof Frame];
      if (prop) r.css[prop] = length(v);
    }
  },
  padding: (r, a: unknown, b?: unknown) => edged(r, 'padding', a, b),
  margin: (r, a: unknown, b?: unknown) => edged(r, 'margin', a, b),
  spacing: (r, v: string | number) => {
    r.css.gap = space(v);
  },
  horizontalSpacing: (r, v: string | number) => {
    r.css['column-gap'] = space(v);
  },
  verticalSpacing: (r, v: string | number) => {
    r.css['row-gap'] = space(v);
  },
  childSpacing: notDrawn('childSpacing'),
  flex: (r, v: string | number) => {
    const known = tokens.flex[String(v)];
    if (known) {
      r.css['flex-grow'] = String(known[0]);
      if (known[1] != null) r.css['flex-shrink'] = String(known[1]);
      if (known[2] != null) r.css['flex-basis'] = known[2];
    } else r.css.flex = String(v);
  },
  grow: (r, v: number | string = 1) => {
    r.css['flex-grow'] = String(v);
  },
  shrink: (r, v: number | string = 1) => {
    r.css['flex-shrink'] = String(tokens.shrink[String(v)] ?? v);
  },
  basis: (r, v: string | number) => {
    r.css['flex-basis'] = length(v);
  },
  align: (r, v: string) => {
    r.css['align-items'] = ALIGN[v] ?? String(tokens.alignment[v] ?? v);
  },
  alignSelf: (r, v: string) => {
    r.css['align-self'] = ALIGN[v] ?? String(tokens.alignment[v] ?? v);
  },
  justify: (r, v: string) => {
    r.css['justify-content'] = JUSTIFY[v] ?? v;
  },
  wrap: (r, v: boolean = true) => {
    r.css['flex-wrap'] = v ? 'wrap' : 'nowrap';
  },
  axis: (r, v: string) => {
    r.css['flex-direction'] = v === 'vertical' ? 'column' : 'row';
  },
  position: (r, edges: Record<string, string | number>) => {
    r.css.position = 'absolute';
    // The axes first, so an edge written beside one is its own.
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
      for (const side of PINNED[key]!) r.css[side] = distance(at);
    }
  },
  zIndex: (r, v: string | number) => {
    r.css['z-index'] = String(typeof v === 'number' ? v : (tokens.zIndex[v] ?? v));
  },
  opacity: (r, v: string | number) => {
    r.css.opacity = String(typeof v === 'number' ? v : (tokens.opacity[v] ?? v));
  },
  corner: (r, v: string | number) => {
    if (v === 'infinite') {
      r.css['border-radius'] = 'calc(infinity * 1px)';
      return;
    }
    const t = sized(tokens.corner, v);
    r.css['border-radius'] = t === undefined ? String(v) : px(t);
  },
  foreground: (r, c: string) => {
    r.css.color = color(c);
  },
  background: (r, c: string) => {
    r.css['background-color'] = color(c);
  },
  /** `v.border(.border, .thin, .top)`: the chain's sides, each `width solid colour`. */
  border: (r, c: string = 'border', w: string | number = 'thin', edge: string = 'all') => {
    const raw = typeof w === 'number' ? w : tokens.borderWidth[w];
    const width = raw === 'hairline' || raw === undefined ? '0.5px' : px(raw);
    for (const side of BORDER_EDGES[edge] ?? BORDER_EDGES.all!)
      r.css[`border-${side}`] = `${width} solid ${color(c)}`;
  },
  /** `v.ring(.primary, .thick)`: the focus ring, a box shadow with no blur (the kit's `0 0 0 2px var(--ring)`) that takes no room. */
  ring: (r, c: string, w: string | number = 'thick') => {
    const raw = typeof w === 'number' ? w : tokens.borderWidth[w];
    const width = raw === 'hairline' || raw === undefined ? '0.5px' : px(raw);
    r.css['box-shadow'] = `0 0 0 ${width} ${color(c)}`;
  },
  shadow: notDrawn('shadow'),
  /**
   * `v.font("48")`, `v.font(.xl)`: the size, its own and its texts' (`--bl-text-size`, as `m$font`); a type role
   * (`v.font(.body)`) is its regular size, line height and tracking (`fontRamp`).
   */
  font: (r, f: string | number) => {
    const role = typeof f === 'string' ? tokens.fontRamp[f] : undefined;
    const t = role ? role[0] : sized(tokens.fontSize, f);
    if (t === undefined) return;
    r.css['font-size'] = px(t);
    r.css['--bl-text-size'] = px(t);
    if (role) {
      r.css['line-height'] = px(role[1]);
      r.css['--bl-text-leading'] = px(role[1]);
      r.css['letter-spacing'] = px(role[2]);
    }
  },
  weight: (r, w: string) => {
    const weight = String(tokens.weight[w] ?? w);
    r.css['font-weight'] = weight;
    r.css['--bl-text-weight'] = weight;
  },
  /** `v.leading("48px")`, `v.leading(.snug)`: its own line height and its texts' (`--bl-text-leading`). */
  leading: (r, l: string | number) => {
    const leading = String(typeof l === 'number' ? `${l}px` : (tokens.leading[l] ?? l));
    r.css['line-height'] = leading;
    r.css['--bl-text-leading'] = leading;
  },
  /** `v.allowsHitTesting(false)`: the pointer passes through; `true` and `.children` take it again. */
  allowsHitTesting: (r, on: boolean | string = true) => {
    r.css['pointer-events'] = on === false ? 'none' : 'auto';
  },
  scale: (r, s: string | number) => {
    const factor = typeof s === 'number' ? s : Number(tokens.scale[s] ?? s);
    r.css.scale = String(Number.isFinite(factor) ? factor : 1);
  },
  rotation: (r, a: string | number) => {
    const degrees = typeof a === 'number' ? a : Number(tokens.rotation[a] ?? a);
    r.css.rotate = `${Number.isFinite(degrees) ? degrees : 0}deg`;
  },
  offset: (r, by: { x?: string | number; y?: string | number } | null | undefined) => {
    const x = by?.x === undefined ? '0px' : space(by.x);
    const y = by?.y === undefined ? '0px' : space(by.y);
    r.css.transform = `translate(${x}, ${y})`;
  },
  /**
   * A variant inside a variant holds while both do. A condition known as the view renders (the app's own boolean,
   * `web`) records its chain into this one while it holds; a live one (a breakpoint, a state) inside a variant has no
   * rule in the stylesheet: the compiler refuses it in a web build (B0960), and the runtime warns.
   */
  when: (r, condition: Value<string | boolean>, build: (v: Recorder) => unknown) => {
    const held = $v(condition);
    if (held === true || held === 'web') build(r);
    else if (
      typeof held === 'string' &&
      (BREAKPOINT(held) !== undefined || STATES.includes(held))
    ) {
      if (globalThis.console)
        console.warn(
          `Bloom DOM: .when(.${held}) inside a variant is not drawn by the DOM renderer`,
        );
    }
  },
};

// The recorder's methods, one per modifier of the spec's list: each records, then hands the recorder back for the next.
const METHODS: Record<string, (this: Recorder, ...args: unknown[]) => Recorder> = {};
for (const name of variantModifiers) {
  const record = RECORDINGS[name] as (r: Recorder, ...args: unknown[]) => void;
  METHODS[name] = function (this: Recorder, ...args: unknown[]) {
    record(this, ...args);
    return this;
  };
}

/** A recorder with nothing recorded. */
const newRecorder = (): Recorder =>
  Object.assign(Object.create(METHODS) as object, { css: {} }) as Recorder;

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
    const recorder = newRecorder();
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
