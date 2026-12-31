// The nodes a whole app asks of the DOM beyond its display nodes (ADR 0004): `ScrollArea`, `LinearGradient`, `RadialGradient`, `Tabs` and `TabItem`,
// the AI chat's turns (`AiChatUserMessage`, `AiChatAssistantMessage`, `AiChatMessageLine`), each drawn as the Kotlin runtime draws it
// (`ui/AiChatMessages.kt`, `Tabs.kt`) from the theme's variables. Their rules are `nodes.css`'s (`/*needs:bl-…*/`).

import { bind, type Child, el, insert, variant } from './core';
import { marksAncestors, pageFlag } from './marks';
import { Button, own, type BloomElement } from './nodes';
import { menuPanel } from './menu';
import { choice } from './choice';
import { applyAdaptiveControls } from './environment';
import { pathSvg } from './svg-icon';
import { colors } from './tokens.generated';
import type { Value } from './reactive';
import { $v, callback, onCleanup } from './reactive';
import { wakeOnInteraction } from './glass';
import { scrollToTopAction } from './navigator';
import { space } from './modifiers';

// ---- ScrollArea -----------------------------------------------------------------------------------

/** A space token (`md`) or a number as CSS. */
function length(v: string | number | null | undefined): string {
  if (v == null) return '0px';
  if (typeof v === 'number') return `${v}px`;
  return /^\d+(\.\d+)?$/.test(v) ? `${v}px` : `var(--space-${v}, ${v})`;
}

/**
 * `ScrollArea { … }`: its children scroll in a column (or a row with `.axis(.horizontal)`) of the area's own box; `.scrollbar(.never)`
 * hides the bar, `.spacing` is the gap between children and `.contentMargins` the padding the content scrolls inside.
 */
/**
 * A horizontal strip a pointer can take hold of (the original's `PostAttachmentsRow` carousel on the web): where it overflows, a mouse press
 * and drag scrolls it, the cursor is a hand (`grab`, `grabbing` while held), and a drag does not end as a tap on what the pointer let go over.
 * A touch scrolls it natively; a keyboard click still goes through.
 */
function dragToScroll(element: HTMLElement, measure?: (extent: number) => void): void {
  let dragging = false;
  const extent = () =>
    element.classList.contains('bl-scroll-area-horizontal') ||
    element.classList.contains('bl-chip-row')
      ? element.scrollWidth - element.clientWidth
      : 0;
  const canDrag = () => extent() > 0;
  const updateCursor = () => {
    const end = extent();
    if (dragging || end > 0) element.dataset.blDragScroll = dragging ? 'grabbing' : 'grab';
    else delete element.dataset.blDragScroll;
    measure?.(end);
  };
  let suppressClick = false;
  let startX = 0;
  let startScroll = 0;
  const stop = () => {
    if (!dragging) return;
    dragging = false;
    window.removeEventListener('blur', cancel);
    window.removeEventListener('mouseup', stop);
    window.removeEventListener('mousemove', move);
    element.style.removeProperty('user-select');
    updateCursor();
  };
  // A release after the window lost focus can still dispatch a click: cancel that tap too.
  const cancel = () => {
    if (!dragging) return;
    suppressClick = true;
    stop();
  };
  const move = (event: MouseEvent) => {
    if (!dragging) return;
    event.preventDefault();
    const walk = event.pageX - startX;
    if (!suppressClick && Math.abs(walk) <= 5) return;
    suppressClick = true;
    element.scrollLeft = startScroll - walk;
  };
  element.addEventListener('pointerenter', updateCursor);
  element.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || !canDrag()) return;
    dragging = true;
    suppressClick = false;
    // No text selection, and no native image drag taking over the move; the click itself stays possible.
    event.preventDefault();
    startX = event.pageX;
    startScroll = element.scrollLeft;
    element.style.userSelect = 'none';
    updateCursor();
    window.addEventListener('blur', cancel);
    window.addEventListener('mouseup', stop);
    window.addEventListener('mousemove', move);
  });
  element.addEventListener('dragstart', (event) => {
    if (dragging || canDrag()) event.preventDefault();
  });
  // A dragged press is not a tap: stop it before the pressable under the pointer (and the post) sees it. Keyboard clicks have no detail.
  element.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    },
    true,
  );
  // The strip may first be drawn off screen, or stop overflowing after a panel widens.
  // Its content row can also change width once a video's dimensions are known.
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(updateCursor) : undefined;
  sizes?.observe(element);
  if (element.childElementCount === 1 && element.firstElementChild)
    sizes?.observe(element.firstElementChild);
  onCleanup(() => {
    sizes?.disconnect();
    stop();
  });
  updateCursor();
}

/** How far past the area's view its end may be and the reader still be at it (`.onAwayFromBottom`): a line's worth, as a list's. */
const SCROLL_END_AWAY = 24;

export function ScrollArea(...children: Child[]): BloomElement {
  // The page's scroll region (`bl-scroll`, what the toolbars' chrome looks for) as a column that gaps and pads its content.
  const e: BloomElement = el('div', 'bl-scroll bl-scroll-area');
  insert(e, children);
  marksAncestors(e);
  let measureButtons: ((extent: number) => void) | undefined;
  // Its end, as a list's (`bl-vlist-end`): a mark after the content, put there once something asks for the end (`.defaultScrollAnchor(.bottom)`,
  // `.onAwayFromBottom`, `.scrollToEnd`). The browser's observer of it says whether the end is in the area's view (`data-at-end`), which the
  // stylesheet's anchoring reads: while it is, the mark is the scroll's anchor and output that arrives keeps the end in view; away from it, the
  // content is, so nothing moves under the reader. The script reads no offset.
  let mark: HTMLElement | undefined;
  let awayFromBottom: ((away: boolean) => unknown) | undefined;
  const end = (): HTMLElement => {
    if (mark) return mark;
    const made = el('div', 'bl-scroll-end');
    made.setAttribute('aria-hidden', 'true');
    e.appendChild(made);
    mark = made;
    if (typeof IntersectionObserver !== 'undefined') {
      let away: boolean | undefined;
      const observer = new IntersectionObserver(
        ([entry]) => {
          const now = !(entry?.isIntersecting ?? true);
          e.toggleAttribute('data-at-end', !now);
          if (now === away) return;
          away = now;
          void awayFromBottom?.(now);
        },
        { root: e, rootMargin: `0px 0px ${SCROLL_END_AWAY}px 0px` },
      );
      observer.observe(made);
      onCleanup(() => observer.disconnect());
    }
    return made;
  };
  return own(e, {
    // `.defaultScrollAnchor(.bottom)` (SwiftUI's, a list's): the area starts at its end and follows it while the reader is there (a command's
    // output), in CSS (`nodes.css`: the end mark is the scroll's first place and, while it is in view, its anchor).
    defaultScrollAnchor: (v: Value<string>) =>
      bind(v, (anchor) => {
        if (anchor === 'bottom') {
          e.dataset.anchor = 'bottom';
          e.toggleAttribute('data-at-end', true);
          end();
        } else delete e.dataset.anchor;
      }),
    // `.onAwayFromBottom { away in … }`: told when the area's end leaves its view (more than a line from it) and comes back: a "Jump to latest".
    onAwayFromBottom: (action: ((away: boolean) => unknown) | null | undefined) => {
      awayFromBottom = callback(action) ?? undefined;
      end();
    },
    // `.scrollToEnd($jump)`: a request, as a list's `.scrollPosition(id:)` is: written true, the area goes to its end (smoothly, the end in view,
    // so it follows again), then false is written back.
    scrollToEnd: (binding: readonly [Value<boolean>, (on: boolean) => unknown]) => {
      const target = end();
      bind(binding[0], (on) => {
        if (!on) return;
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        void binding[1](false);
      });
    },
    axis: (v: Value<string>) =>
      bind(v, (axis) => {
        const horizontal = axis === 'horizontal';
        e.classList.toggle('bl-scroll-area-horizontal', horizontal);
        if (horizontal && !e.dataset.drag) {
          e.dataset.drag = '1';
          dragToScroll(e, (end) => measureButtons?.(end));
        } else if (!horizontal) measureButtons?.(0);
      }),
    // Share the drag affordance's observer of the viewport and the content row.
    scrollButtons: (measure: (extent: number) => void) => {
      measureButtons = measure;
    },
    spacing: (v: Value<string | number>) => bind(v, (s) => e.style.setProperty('gap', length(s))),
    contentMargins: (a: Value<string | number>, b?: Value<string | number>) => {
      const edge = b === undefined ? 'all' : String($v(a));
      const amount = length($v(b === undefined ? a : b));
      const sides =
        edge === 'horizontal'
          ? ['left', 'right']
          : edge === 'vertical'
            ? ['top', 'bottom']
            : edge === 'all'
              ? ['top', 'right', 'bottom', 'left']
              : [edge];
      for (const side of sides) e.style.setProperty(`padding-${side}`, amount);
    },
    contentGrows: (v: Value<boolean> = true) =>
      bind(v, (grows) => e.classList.toggle('bl-scroll-area-grows', !!grows)),
    // `never` (or the older `hidden`), `hover` and `always`: the page's stylesheet draws the bar, or not, from this.
    scrollbar: (v: Value<string>) =>
      bind(v, (mode) => e.setAttribute('data-scrollbar', String(mode))),
    scrollbarSide: () => {},
    scrollDismissesKeyboard: () => {},
    keyboardTaps: () => {},
    safeAreaInset: () => {},
    safeAreaBar: () => {},
  });
}

/**
 * `ChipRow { … }` (the kit's `ChipRow`): its chips in a row that scrolls sideways, 8 apart (`.spacing`), whose ends fade where there is more
 * to see (a mask, so the edge fades into whatever is behind the row; a scroll-driven animation sets each end, nothing measured). `.ringInset`
 * keeps room on every side for a chip's focus ring (4 by default), so the scroller never cuts it; `.contentInset` pads both ends inside the
 * scroll. A mouse drags it as a finger does. Its semantics are the caller's (`.label`, a group by default).
 */
export function ChipRow(...chips: Child[]): BloomElement {
  // Greedy across its column (`bl-wide`, as the kit's row stretches): chips wider than the column scroll it rather than widen it.
  const e: BloomElement = el('div', 'bl-chip-row bl-wide');
  e.setAttribute('role', 'group');
  insert(e, chips);
  dragToScroll(e);
  return own(
    e,
    {
      spacing: (v: Value<string | number>) =>
        bind(v, (s) => e.style.setProperty('--bl-chip-row-gap', space(s) ?? '0px')),
      contentInset: (v: Value<string | number>) =>
        bind(v, (s) => e.style.setProperty('--bl-chip-row-inset', space(s) ?? '0px')),
      ringInset: (v: Value<string | number>) =>
        bind(v, (s) => e.style.setProperty('--bl-chip-row-ring', space(s) ?? '0px')),
      // A tap on a chip reaches it whether or not a keyboard is open: the web keeps no keyboard to dismiss first.
      keyboardTaps: () => {},
    },
    'chipRow',
  );
}

// ---- LinearGradient -------------------------------------------------------------------------------

/** A colour token as CSS: a role (`background`, `primary/60`), `clear`, `black`, `white`, or a colour as written. */
export function cssColor(token: unknown): string {
  const text = String(token);
  if (text === 'clear' || text === 'transparent') return 'transparent';
  if (text === 'black') return '#000';
  if (text === 'white') return '#fff';
  const [name, opacity] = text.split('/') as [string, string | undefined];
  const base =
    colors[name] ?? (name === 'surfaceFill' ? 'var(--bloom-surface, var(--bloom-page))' : name);
  if (opacity === undefined) return base;
  const percent = Number(opacity) <= 1 ? Number(opacity) * 100 : Number(opacity);
  return `color-mix(in srgb, ${base} ${percent}%, transparent)`;
}

const ANCHORS: Readonly<Record<string, readonly [number, number]>> = {
  top: [0.5, 0],
  bottom: [0.5, 1],
  leading: [0, 0.5],
  trailing: [1, 0.5],
  center: [0.5, 0.5],
  topLeading: [0, 0],
  topTrailing: [1, 0],
  bottomLeading: [0, 1],
  bottomTrailing: [1, 1],
  'top-leading': [0, 0],
  'top-trailing': [1, 0],
  'bottom-leading': [0, 1],
  'bottom-trailing': [1, 1],
};

/** `LinearGradient(colors: […], startPoint: .top, endPoint: .bottom)`: a layer of the colours from one anchor to the other. */
export function LinearGradient(
  stops: Value<readonly unknown[]>,
  start: Value<string> = 'top',
  end: Value<string> = 'bottom',
): BloomElement {
  const e: BloomElement = el('div', 'bl-gradient');
  e.setAttribute('aria-hidden', 'true');
  const paint = () => {
    const [x1, y1] = ANCHORS[String($v(start))] ?? [0.5, 0];
    const [x2, y2] = ANCHORS[String($v(end))] ?? [0.5, 1];
    // CSS angles run clockwise from "up": the gradient line from the start to the end anchor.
    const angle = (Math.atan2(x2 - x1, -(y2 - y1)) * 180) / Math.PI;
    // A colour evenly spaced, or a `Gradient.Stop(color:location:)` at its own location (`{ color, location }`).
    const list = ($v(stops) ?? []).map((item) => {
      if (item !== null && typeof item === 'object' && !Array.isArray(item) && 'color' in item) {
        const { color, location } = item as { color: unknown; location?: number };
        return typeof location === 'number'
          ? `${cssColor(color)} ${location * 100}%`
          : cssColor(color);
      }
      return cssColor(Array.isArray(item) ? item[0] : item);
    });
    e.style.backgroundImage = `linear-gradient(${Math.round(angle)}deg, ${list.join(', ')})`;
  };
  bind(stops, paint);
  bind(start, paint);
  bind(end, paint);
  return e;
}

/** A gradient's colours or `{ color, location }` stops as `[css, location]` pairs, each location in [0, 1] and in order (evenly spaced when unset). */
function gradientStops(stops: readonly unknown[]): [string, number][] {
  const given = stops.map((item): [string, number | undefined] => {
    if (item !== null && typeof item === 'object' && !Array.isArray(item) && 'color' in item) {
      const { color, location } = item as { color: unknown; location?: number };
      return [cssColor(color), typeof location === 'number' ? location : undefined];
    }
    return [cssColor(Array.isArray(item) ? item[0] : item), undefined];
  });
  let previous = 0;
  return given.map(([color, location], i) => {
    const even = given.length > 1 ? i / (given.length - 1) : 0;
    previous = Math.max(previous, Math.min(1, Math.max(0, location ?? even)));
    return [color, previous];
  });
}

/** A radial gradient's centre: a unit point's token (`'center'`, `'top-leading'`) or `UnitPoint(x:y:)`'s fractions, `[x, y]`. */
export type GradientCenter = string | readonly [number, number];

/** A centre's fractions of the box: a point as it is, a token by `ANCHORS`, the middle otherwise. */
export function gradientCenter(center: GradientCenter | undefined): readonly [number, number] {
  if (Array.isArray(center)) return [Number(center[0]) || 0, Number(center[1]) || 0];
  return ANCHORS[String(center)] ?? [0.5, 0.5];
}

/**
 * `RadialGradient(colors: […], center: .center, startRadius: 0, endRadius: 120)` (SwiftUI's): a layer of the colours in circles
 * round a unit point of its box (a token, or `UnitPoint(x:y:)`'s `[x, y]`), the first at `startRadius` points from it and the last
 * at `endRadius` (CSS's `radial-gradient()`, a circle of `endRadius`, each colour's location carried between the two radii). Past
 * `endRadius` the last colour fills the box.
 */
export function RadialGradient(
  stops: Value<readonly unknown[]>,
  center: Value<GradientCenter> = 'center',
  startRadius: Value<number> = 0,
  endRadius: Value<number> = 0,
): BloomElement {
  const e: BloomElement = el('div', 'bl-gradient');
  e.setAttribute('aria-hidden', 'true');
  const paint = () => {
    const [x, y] = gradientCenter($v(center));
    const start = Math.max(0, Number($v(startRadius)) || 0);
    const end = Math.max(start, Number($v(endRadius)) || 0);
    const list = gradientStops($v(stops) ?? []);
    const first = list[0];
    if (!first) {
      e.style.backgroundImage = '';
      return;
    }
    // One colour, or no ring to spread over: the first colour over the whole box (as LinearGradient with no direction).
    if (list.length === 1 || end <= 0) {
      e.style.backgroundImage = `linear-gradient(${first[0]}, ${first[0]})`;
      return;
    }
    const rings = list.map(([color, at]) => `${color} ${start + at * (end - start)}px`);
    e.style.backgroundImage = `radial-gradient(circle ${end}px at ${x * 100}% ${y * 100}%, ${rings.join(', ')})`;
  };
  bind(stops, paint);
  bind(center, paint);
  bind(startRadius, paint);
  bind(endRadius, paint);
  return e;
}

// ---- Tabs -----------------------------------------------------------------------------------------

type Selection = readonly [Value<string>, (id: string) => unknown];

/** `TabItem("all", "All").count(3)`: one tab of a `Tabs`: its label, and the count that rides beside it. */
export function TabItem(id: Value<string>, label: Value<string>): BloomElement {
  const e: BloomElement = el('button', 'bl-tabitem');
  (e as BloomElement & HTMLButtonElement).type = 'button';
  e.setAttribute('role', 'tab');
  // The glyph is in the tab only once it has one: an empty one would still take the label's 6 of gap (its CSS `display` outranks `hidden`), so every
  // text tab would stand 6 wider than the kit's, its label 6 off its 10 of padding.
  const icon = el('span', 'bl-tabitem-icon');
  const text = el('span', 'bl-tabitem-label');
  const count = el('span', 'bl-tabitem-count');
  count.hidden = true;
  const trailing = el('span', 'bl-tabitem-trailing');
  trailing.hidden = true;
  e.append(text, count, trailing);
  bind(id, (v) => {
    e.dataset.tabId = String(v);
  });
  bind(label, (v) => {
    text.textContent = v ?? '';
    e.setAttribute('aria-label', v ?? '');
  });
  return own(e, {
    count: (v: Value<number | null | undefined>) =>
      bind(v, (n) => {
        count.textContent = n == null ? '' : String(n);
        count.hidden = n == null || n === 0;
      }),
    icon: (path: Value<string>) => {
      icon.replaceChildren();
      if (!icon.isConnected || icon.parentNode !== e) e.prepend(icon);
      bind(path, (d) => {
        icon.replaceChildren(pathSvg(String(d), 18));
      });
    },
    iconOnly: (v: Value<boolean> = true) =>
      bind(v, (only) => e.classList.toggle('bl-tabitem-icon-only', !!only)),
    trailing: (...views: Child[]) => {
      insert(trailing, views);
      trailing.hidden = false;
    },
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        (e as BloomElement & HTMLButtonElement).disabled = !!d;
        e.classList.toggle('bl-disabled', !!d);
      }),
    reorderable: () => {},
    onLongPress: () => {},
  });
}

/**
 * The indicator's glide (Material 3's tabs): the emphasised curve, 250ms for a neighbouring tab and longer the farther it goes (a millisecond for every 10
 * pixels, 400ms at most), its leading edge a little ahead and its trailing edge a little behind, so it stretches as it leaves and settles as it lands.
 */
const INDICATOR_SHORT = 250;
const INDICATOR_LONG = 400;
/** How much of the glide the leading edge is ahead of the trailing one, as a share of it. */
const INDICATOR_LEAD = 0.2;
/** Keyframes a glide is sampled at: the two edges move on curves of their own, so the transform between them is written out. */
const INDICATOR_FRAMES = 24;

/** `cubic-bezier(x1, y1, x2, y2)` at progress `t`: the curve's y where its x is `t` (Newton's steps, then halving). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, u: number) =>
    3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  const slope = (a: number, b: number, u: number) =>
    3 * a * (1 - u) ** 2 + 6 * (b - a) * u * (1 - u) + 3 * (1 - b) * u * u;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 6; i++) {
      const d = slope(x1, x2, u);
      if (Math.abs(d) < 1e-6) break;
      u -= (at(x1, x2, u) - t) / d;
    }
    if (u < 0 || u > 1 || Math.abs(at(x1, x2, u) - t) > 1e-4) {
      let low = 0;
      let high = 1;
      u = t;
      for (let i = 0; i < 30; i++) {
        if (at(x1, x2, u) < t) low = u;
        else high = u;
        u = (low + high) / 2;
      }
    }
    return at(y1, y2, u);
  };
}

/** Material's emphasised curve. */
const EMPHASIZED = cubicBezier(0.2, 0, 0, 1);

/** Where an indicator is: its left edge in the row and its width. */
interface Stand {
  readonly x: number;
  readonly width: number;
}

/**
 * The keyframes of a glide from `from` to `to` (`width` is the indicator's own, which a frame's `scaleX` is a share of): the edge on the side it travels
 * to moves on the curve's first part, the other on its last, so it stretches and settles; and its length.
 */
export function indicatorGlide(from: Stand, to: Stand): { frames: Keyframe[]; duration: number } {
  const distance = Math.abs(to.x + to.width / 2 - (from.x + from.width / 2));
  const duration = Math.min(INDICATOR_LONG, INDICATOR_SHORT + distance / 10);
  const right = to.x + to.width >= from.x + from.width;
  const lead = (t: number) => EMPHASIZED(Math.min(1, t / (1 - INDICATOR_LEAD)));
  const trail = (t: number) => EMPHASIZED(Math.max(0, (t - INDICATOR_LEAD) / (1 - INDICATOR_LEAD)));
  const frames: Keyframe[] = [];
  for (let i = 0; i <= INDICATOR_FRAMES; i++) {
    const t = i / INDICATOR_FRAMES;
    const l = from.x + (to.x - from.x) * (right ? trail(t) : lead(t));
    const r =
      from.x + from.width + (to.x + to.width - from.x - from.width) * (right ? lead(t) : trail(t));
    const scale = to.width > 0 ? Math.max(0, r - l) / to.width : 1;
    frames.push({
      transform: `translateX(${+l.toFixed(2)}px) scaleX(${+scale.toFixed(4)})`,
      offset: t,
    });
  }
  return { frames, duration };
}

/** Where the indicator stands under a tab: half the width of its label's area (the tab less its padding), centred under it, from the row's start. */
function indicatorUnder(tab: HTMLElement, left: number, width: number): Stand {
  const style = getComputedStyle(tab);
  const start = Number.parseFloat(style.paddingLeft) || 0;
  const end = Number.parseFloat(style.paddingRight) || 0;
  const label = Math.max(0, width - start - end);
  return { x: left + start, width: label };
}

/**
 * `Tabs($selected) { TabItem(…) … }.style(.underline | .pill | .filled)`: a row of tabs, the chosen one the binding's. The underline style marks it with
 * an indicator as wide as the tab's label, under it on the strip's baseline (the original app's underline), its top corners rounded, which slides to the tab chosen next
 * and takes its width there (a transform on the compositor; at once under reduced motion). The tab is measured here, by the strip (a `ResizeObserver`
 * puts the indicator back under it when the tab or the row changes size): an app never measures it. A press marks its tab and starts the glide in the
 * frame after it, and the app is given the choice once that is painted (`choice.ts`): what the app does with it never holds the mark back.
 */
export function Tabs(selection: Selection, ...items: Child[]): BloomElement {
  // The strip (its fill and its baseline), the box that scrolls the tabs and fades at its ends (`nodes.css`), and in it, in one cell, the row of tabs and
  // the indicator over its foot: both scroll with the tabs, and neither takes room from the other.
  const e: BloomElement = el('div', 'bl-tabs');
  applyAdaptiveControls(e);
  const scroller = el('div', 'bl-tabs-scroll');
  const row = el('div', 'bl-tabs-row');
  row.setAttribute('role', 'tablist');
  insert(row, items);
  const indicator = el('div', 'bl-tabs-indicator');
  indicator.setAttribute('aria-hidden', 'true');
  scroller.append(row, indicator);
  e.appendChild(scroller);
  const setStyle = variant(e, 'bl-tabs-', 'underline');
  // A press marks its tab (and moves the indicator) in the frame after it; the app has the choice once that is painted (`choice.ts`).
  const pick = choice(selection);
  let shown: string | undefined;
  // Frames a detached strip waits to be put on the page before it gives up showing its tab.
  let waits = 0;
  // The tab the indicator is under, and where it stands (none before the first time it is placed).
  let chosenTab: HTMLElement | undefined;
  let standing: { readonly x: number; readonly width: number } | undefined;
  // The tab the indicator stands under (its id): a choice of another, once that tab is laid out, glides there.
  let standingUnder: string | undefined;
  // The glide running, if one is: a choice made while it runs starts the next glide from where the indicator is drawn.
  let gliding: Animation | undefined;
  /** Where the indicator is drawn now: its place mid-glide (its transform's translation and scale of its width), else where it stands. */
  const drawnAt = (): Stand | undefined => {
    if (!standing) return undefined;
    if (!gliding || gliding.playState !== 'running') return standing;
    const matrix = getComputedStyle(indicator).transform;
    const parts = /matrix\(([^)]+)\)/.exec(matrix)?.[1]?.split(',').map(Number);
    if (!parts || parts.length < 6 || parts.some(Number.isNaN)) return standing;
    return { x: parts[4]!, width: parts[0]! * standing.width };
  };
  /** Puts the indicator under the chosen tab: gliding there when the choice changed since it last stood, at once otherwise. */
  const stand = () => {
    const tab = chosenTab;
    // A tab not laid out yet (a strip drawn before it is on the page) is stood under once it is: the observer says when.
    if (!tab?.isConnected) return;
    const width = tab.offsetWidth;
    if (!width) return;
    const left = tab.offsetLeft;
    // Centre the chosen tab using its indicator geometry. The browser clamps the
    // strip's scroll range. scrollIntoView would scroll the enclosing Deck too.
    if (shown !== tab.dataset.tabId) {
      shown = tab.dataset.tabId;
      scroller.scrollLeft = left + (width - scroller.clientWidth) / 2;
    }
    if (!e.classList.contains('bl-tabs-underline')) return;
    const slide = standingUnder !== undefined && standingUnder !== tab.dataset.tabId;
    standingUnder = tab.dataset.tabId;
    const to = indicatorUnder(tab, left, width);
    if (standing && to.x === standing.x && to.width === standing.width) return;
    // A tab that changes size mid-glide (its label turning medium as it is chosen) retargets the glide from where it is, never a jump.
    const from = slide || gliding?.playState === 'running' ? drawnAt() : undefined;
    gliding?.cancel();
    gliding = undefined;
    standing = to;
    indicator.style.width = `${to.width}px`;
    indicator.style.transform = `translateX(${to.x}px)`;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!from || still || from.width <= 0 || to.width <= 0) return;
    if (typeof indicator.animate !== 'function') return;
    // From where it is drawn (the tab before, or mid-way to it), its edges gliding to this tab's, on the compositor.
    const { frames, duration } = indicatorGlide(from, to);
    gliding = indicator.animate(frames, { duration, easing: 'linear' });
  };
  // The tab, or the row, changes size (its label is read again, a face loads, the strip is laid out anew): the indicator goes under it at once.
  const sized =
    typeof ResizeObserver === 'function' ? new ResizeObserver(() => stand()) : undefined;
  sized?.observe(row);
  onCleanup(() => sized?.disconnect());
  const mark = () => {
    const chosen = String(pick.shown());
    let found: HTMLElement | undefined;
    for (const tab of row.querySelectorAll<HTMLElement>('[data-tab-id]')) {
      const on = tab.dataset.tabId === chosen;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on) found = tab;
    }
    if (found !== chosenTab) {
      if (chosenTab) sized?.unobserve(chosenTab);
      if (found) sized?.observe(found);
    }
    chosenTab = found;
    stand();
    // A row that scrolls shows the tab that was chosen: centred where it can be, along the row only (the page does not move). A strip built
    // before it is on the page (a route opened on its third tab) shows it once it is: a detached tab has nowhere to scroll to.
    if (found && !found.isConnected && typeof requestAnimationFrame !== 'undefined' && waits++ < 60)
      requestAnimationFrame(mark);
  };
  bind(pick.shown, mark);
  // Tabs drawn later (a `for`, a branch) are marked as they arrive.
  if (typeof MutationObserver !== 'undefined')
    new MutationObserver(mark).observe(row, { childList: true, subtree: true });
  // `.pressOpenTab(…)`: what a press on the tab already open does. `report` (the default) gives the app its value again; `reselect` takes
  // the screen the strip is in back to its very top instead (the navigator's `scrollToTop`, read here where the strip is built, so it is
  // the strip's own stack), as Android's strip hands it to the screen's reselect.
  let openTab = 'report';
  const toTop = scrollToTopAction();
  e.addEventListener('click', (event) => {
    const tab = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-tab-id]');
    if (!tab || (tab as HTMLButtonElement).disabled) return;
    const id = tab.dataset.tabId ?? '';
    if (openTab === 'reselect' && id === String(pick.shown())) {
      toTop();
      return;
    }
    pick.choose(id);
  });
  return own(e, {
    style: (v: Value<string>) => {
      setStyle(v);
      // A strip that becomes `underline` puts its indicator under its tab.
      queueMicrotask(stand);
    },
    fullWidth: (v: Value<boolean> = true) =>
      bind(v, (full) => e.classList.toggle('bl-tabs-full', !!full)),
    // `.separator(.none)`: the underline strip without its own baseline, for a row that draws the rule itself (a card's header, edge to edge).
    separator: (v: Value<string>) =>
      bind(v, (s) => e.classList.toggle('bl-tabs-bare', s === 'none')),
    onReorder: () => {},
    dragTranslation: () => {},
    pressOpenTab: (v: Value<string>) =>
      bind(v, (mode) => {
        openTab = mode === 'reselect' ? 'reselect' : 'report';
      }),
  });
}

// ---- the AI chat's turns --------------------------------------------------------------------------

/** What a turn's options say: whether it fades in, and the buttons or the feedback row under it. */
interface TurnOptions {
  readonly animate?: boolean;
  readonly actions?: Child;
  readonly feedback?: Child;
}

/** `AiChatMessageLine("…")`, `AiChatMessageLine(Markdown(…))`: a paragraph of a turn, or any view as a block of it. */
export function AiChatMessageLine(content: Value<unknown> | Child): BloomElement {
  const e: BloomElement = el('div', 'bl-chat-line');
  const place = (value: unknown) => {
    if (typeof value === 'string') {
      const text = el('span', 'bl-chat-line-text');
      text.textContent = value;
      e.replaceChildren(text);
    } else {
      e.replaceChildren();
      insert(e, value as Child);
    }
  };
  bind(content as Value<unknown>, place);
  return own(e, {
    tint: (v: Value<string>) =>
      bind(v, (tone) => e.classList.toggle('bl-chat-line-secondary', tone === 'secondary')),
    selectable: (v: Value<boolean> = true) =>
      bind(v, (on) => e.classList.toggle('bl-chat-line-fixed', !on)),
  });
}

/** `AiChatUserMessage(AiChatMessageLine("…"), { animate: false })`: what the person wrote, on a card at the end of the column. */
export function AiChatUserMessage(
  content: Child,
  options?: Value<TurnOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-chat-turn bl-chat-user');
  const card = el('div', 'bl-chat-user-card');
  insert(card, content);
  e.appendChild(card);
  const given = options === undefined ? undefined : $v(options);
  if (given?.actions !== undefined) {
    const actions = el('div', 'bl-chat-actions');
    insert(actions, given.actions);
    e.appendChild(actions);
  }
  e.classList.toggle('bl-chat-reveal', given?.animate !== false);
  return e;
}

/** `AiChatAssistantMessage(AiChatMessageLine(Markdown(…)), { animate: false })`: the agent's reply in the page's own text, full width. */
export function AiChatAssistantMessage(
  content: Child,
  options?: Value<TurnOptions | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-chat-turn bl-chat-assistant');
  insert(e, content);
  const given = options === undefined ? undefined : $v(options);
  if (given?.feedback !== undefined) {
    const feedback = el('div', 'bl-chat-feedback');
    insert(feedback, given.feedback);
    e.appendChild(feedback);
  }
  e.classList.toggle('bl-chat-reveal', given?.animate !== false);
  return e;
}

// ---- ContextMenu ----------------------------------------------------------------------------------

/**
 * `ContextMenu(view, Item(…)…)` places a menu where the pointer pressed or beside the focused control when opened by keyboard.
 * The view keeps its own presses and selection.
 */
export function ContextMenu(view: Child, ...rows: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-context-menu');
  insert(e, view);
  // Only the content takes focus. A plain view needs a visible keyboard stop,
  // while a row with its own actions should keep exactly its existing stops.
  const content = e.firstElementChild;
  const stops = 'button, input, select, textarea, a[href], [contenteditable], [tabindex]';
  const plain =
    content instanceof HTMLElement && !content.matches(stops) && !content.querySelector(stops)
      ? content
      : null;
  const anchor = el('span', 'bl-context-anchor bl-context-trigger');
  anchor.setAttribute('aria-hidden', 'true');
  e.appendChild(anchor);
  let trigger: HTMLElement = e;
  const menu = menuPanel(rows, {
    anchor,
    contextual: true,
    control: () => trigger,
    dismiss: () => menu.hide(),
    closedWithOwner: () => {},
  });
  const targetOf = (event: Event) => {
    const target = event.target;
    if (
      event.defaultPrevented ||
      !(target instanceof Element) ||
      target.closest(
        'input, textarea, select, a[href], [contenteditable]:not([contenteditable="false"])',
      ) ||
      target.closest('.bl-context-menu') !== e ||
      e.classList.contains('bl-context-disabled')
    )
      return;
    const control = target.closest<HTMLElement>(stops);
    return control && e.contains(control) ? control : (e.querySelector<HTMLElement>(stops) ?? e);
  };
  const openAt = (control: HTMLElement, x: number, y: number) => {
    trigger = control;
    // The wrapper uses display:contents. The point's containing block may be
    // a scrolled panel whose origin is far from the viewport's top left.
    anchor.style.left = anchor.style.top = '0px';
    const origin = anchor.getBoundingClientRect();
    anchor.style.left = `${x - origin.left}px`;
    anchor.style.top = `${y - origin.top}px`;
    menu.show();
  };
  e.addEventListener('keydown', (event) => {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
    const target = targetOf(event);
    if (!target) return;
    event.preventDefault();
    trigger = target;
    menu.show('first');
  });
  e.addEventListener('contextmenu', (event) => {
    const target = targetOf(event);
    if (!target) return;
    event.preventDefault();
    openAt(target, event.clientX, event.clientY);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const setDisabled = (off: boolean) => {
    e.classList.toggle('bl-context-disabled', off);
    if (off) {
      cancel();
      menu.hide();
    }
    if (plain) {
      plain.tabIndex = off ? -1 : 0;
      if (off) plain.removeAttribute('aria-keyshortcuts');
      else plain.setAttribute('aria-keyshortcuts', 'Shift+F10');
    }
  };
  setDisabled(false);
  e.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    const target = targetOf(event);
    if (!target) return;
    const { clientX, clientY } = event;
    cancel();
    timer = setTimeout(() => openAt(target, clientX, clientY), 450);
  });
  for (const name of ['pointerup', 'pointercancel', 'pointermove', 'scroll'] as const)
    e.addEventListener(name, cancel, { passive: true });
  onCleanup(cancel);
  return own(e, {
    // `presentedAt` and `actions` are the native menu's; a disabled menu opens nothing.
    presentedAt: () => {},
    actions: () => {},
    disabled: (v: Value<boolean> = true) => bind(v, setDisabled),
  });
}

// ---- AmbientField ---------------------------------------------------------------------------------

/** How long the field drifts once it wakes: the blobs' rise (the last starts at 1.19 s and takes 2.4 s) and a little drift after it. */
const AMBIENT_AWAKE_MS = 4400;

/** Below this voice level the field is at silence: no swell, no pulse, and its drift is the wake's. */
const AMBIENT_LIVE = 0.01;

/** The voice level the field answers: the louder of what is heard and what is said, 0 to 1. */
export function ambientLevel(input?: number | null, output?: number | null): number {
  const level = Math.max(Number(input) || 0, Number(output) || 0);
  return Math.min(1, Math.max(0, level));
}

/**
 * `AmbientField({ intensity: 1 })`: the colour field behind the welcome and the chat; it fills its parent and takes no touch. Its blobs rise
 * once, and drift only while it is awake (`data-awake`): for a while after it comes into view and after the person touches, presses or
 * focuses the screen it is on (its parent), as Alia's light does (`wakeOnInteraction`); out of view or at rest it keeps its place and asks
 * for no frame.
 *
 * `input` and `output` are the voice heard now, 0 to 1 (`AudioStream.inputLevel`, `outputLevel`): the louder of the two swells each blob
 * by its reach, beats it on a 900 ms pulse and brightens it (Gemies' `AmbientField.tsx`, `useAmbientWave`), and keeps it drifting while
 * there is any (`data-live`). The level is a CSS property the field eases itself (`--bl-ambient-level`), so a meter's 25 readings a
 * second are no jumps; at silence the swell is none and nothing moves.
 */
export function AmbientField(
  options?: Value<
    | { intensity?: number; paused?: boolean; input?: number | null; output?: number | null }
    | null
    | undefined
  >,
): BloomElement {
  const e: BloomElement = el('div', 'bl-ambient');
  e.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i++) {
    const blob = el('span', 'bl-ambient-blob');
    blob.appendChild(el('span', 'bl-ambient-swell'));
    e.appendChild(blob);
  }
  bind(options, (given) => {
    e.style.setProperty('--bl-ambient-opacity', String(given?.intensity ?? 1));
    e.toggleAttribute('data-paused', !!given?.paused);
    const level = ambientLevel(given?.input, given?.output);
    e.style.setProperty('--bl-ambient-level', String(level));
    e.toggleAttribute('data-live', level > AMBIENT_LIVE);
  });
  let visible = true;
  let awake = false;
  const show = () => e.toggleAttribute('data-awake', awake && visible);
  let waker: { wake: () => void; stop: () => void } | undefined;
  // The field takes no touch: the screen it fills is what the person touches, its parent once it is in the page, or the
  // view it is drawn under when it is a background (`.bl-underlay` holds the field alone).
  const listen = () => {
    const screen = e.parentElement?.closest<HTMLElement>(':not(.bl-underlay)');
    if (waker || !screen) return;
    waker = wakeOnInteraction(
      screen,
      () => {
        awake = true;
        show();
      },
      () => {
        awake = false;
        show();
      },
      AMBIENT_AWAKE_MS,
    );
  };
  const view =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([entry]) => {
          const was = visible;
          visible = entry?.isIntersecting ?? true;
          listen();
          if (visible && !was) waker?.wake();
          else show();
        })
      : undefined;
  if (view) {
    visible = false;
    view.observe(e);
  } else
    queueMicrotask(() => {
      listen();
      waker?.wake();
    });
  onCleanup(() => {
    view?.disconnect();
    waker?.stop();
  });
  return own(e, {
    paused: (v: Value<boolean> = true) => bind(v, (on) => e.toggleAttribute('data-paused', !!on)),
  });
}

// ---- SuggestionStack ------------------------------------------------------------------------------

/** A card of the welcome deck (`WelcomeSuggestion`). */
interface Suggestion {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
}

/** The deck's own words, what choosing a card does, and who hears that the first card has scrolled away (the reading). */
interface DeckOptions {
  readonly greeting: string;
  readonly subtitle?: string | null;
  readonly heading?: Child;
  readonly summary?: ((item: Suggestion) => Child) | null;
  readonly detail?: ((item: Suggestion, choose: () => void) => Child) | null;
  readonly onSelect: (id: string) => unknown;
  readonly onReadingChange?: ((reading: boolean) => unknown) | null;
  /** Each new value folds the deck back to its top (the reading's close): a request, not a state. */
  readonly foldRequest?: number | null;
}

/**
 * Where a turn of the wheel takes the deck's opening (px from its top; `stop` is where it is open), or null when the page's own scroll
 * should run: forward from anywhere short of the stop opens it, back from the stop (or from inside the opening) folds it, and nothing
 * else (past the stop the cards scroll freely, at the top a turn back has nowhere to go). The direction decides, as a flick does on the
 * native apps (`snapTarget` in `SuggestionStackMotion.kt`): a wheel has no speed worth reading, and the browser's own snap would send a
 * single notch back to where it came from.
 */
export function deckWheelTarget(at: number, delta: number, stop: number): number | null {
  if (stop <= 0 || delta === 0) return null;
  if (delta > 0) return at < stop - 1 ? stop : null;
  return at > 0.5 && at <= stop + 1 ? 0 : null;
}

// The scroll host and click targets are the same for custom and default card content.
function defaultDeckSummary(item: Suggestion): Child {
  const symbol = el('span', 'bl-suggestion-symbol');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = item.icon;
  const lines = el('span', 'bl-suggestion-lines');
  const strong = el('strong', '');
  strong.textContent = item.title;
  const preview = el('span', 'bl-suggestion-preview');
  preview.textContent = item.body;
  lines.append(strong, preview);
  return [symbol, lines];
}

function defaultDeckDetail(item: Suggestion, choose: () => void): Child {
  const ornament = el('span', 'bl-suggestion-ornament');
  ornament.setAttribute('aria-hidden', 'true');
  ornament.textContent = item.icon;
  const head = el('div', 'bl-suggestion-title');
  const h2 = el('h2', '');
  h2.textContent = item.title;
  head.append(h2);
  const body = el('p', 'bl-suggestion-body');
  body.textContent = item.body;
  const action = el('div', 'bl-suggestion-action');
  // The action is Bloom's Button (ADR 0015): outline in the accent, compact, its words and a chevron.
  const chevron = el('span', 'bl-suggestion-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.textContent = '›';
  const button = Button(item.actionLabel, chevron);
  button.$own!.style!('outline' as never);
  button.$own!.size!('compact' as never);
  button.$own!.tint!('accent' as never);
  button.addEventListener('click', choose);
  action.appendChild(button);
  return [ornament, head, body, action];
}

/**
 * `SuggestionStack(cards, { greeting, subtitle, onSelect, onReadingChange, foldRequest })`: the welcome's deck (`suggestion-stack/SuggestionStack.web.tsx`): a
 * greeting over cards that stack as covers and fan open as the page scrolls (a CSS scroll timeline, no script), the first one's
 * cover opening them; a card's action chooses it; `onReadingChange` hears whether the first card has scrolled away, and each new
 * `foldRequest` folds it back to its top. It is the page's scroll region.
 */
export function SuggestionStack(
  cards: Value<readonly Suggestion[]>,
  options: Value<DeckOptions>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-scroll bl-suggestion-deck');
  marksAncestors(e);
  // A deck with cards on the page's own scroll (not a sheet's or a dialog's) snaps the page (`nodes.css`): the page says so, once the deck is in it.
  let onPage = false;
  const placeDeck = () =>
    queueMicrotask(() =>
      pageFlag('bl-page-deck', e, onPage && e.isConnected && !e.closest('.bl-dialog-root')),
    );
  onCleanup(() => {
    onPage = false;
    pageFlag('bl-page-deck', e, false);
  });
  const column = el('div', 'bl-suggestion-column');
  const heading = el('header', 'bl-suggestion-heading');
  column.appendChild(heading);
  // The top snap position of the opening (`nodes.css`): the page rests here or at the stop, never between.
  const home = el('div', 'bl-suggestion-home');
  home.setAttribute('aria-hidden', 'true');
  const stage = el('div', 'bl-suggestion-stage');
  const marker = el('div', 'bl-suggestion-marker');
  marker.setAttribute('aria-hidden', 'true');
  const stop = el('div', 'bl-suggestion-stop');
  stop.setAttribute('aria-hidden', 'true');
  const list = el('div', 'bl-suggestion-list');
  stage.append(marker, stop, list);
  column.appendChild(stage);
  e.append(home, column);

  // The deck scrolls with whatever scrolls its screen: the document where the panel is a column of the page (the default, `nodes.css`), a host's
  // scroller where a host gives one (a sheet's body), and the deck itself in a box of its own (a bounded panel). The CSS snap is that scroller's.
  const own = () => /auto|scroll/.test(getComputedStyle(e).overflowY);
  const host = (): HTMLElement | null => {
    for (let n = e.parentElement; n && n !== e.ownerDocument.body; n = n.parentElement)
      if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    return null;
  };
  const box = (): HTMLElement | null => (own() ? e : host());
  const page = () =>
    (box() ?? e.ownerDocument.scrollingElement ?? e.ownerDocument.documentElement) as HTMLElement;
  const win = () => box() ?? e.ownerDocument.defaultView ?? globalThis;
  const events = () => box() ?? e.ownerDocument;
  // Where the CSS snap puts the stage: its top less its scroll margin and the scroller's scroll padding (a toolbar's room).
  const stopTop = () => {
    const scroller = box();
    const edge =
      (parseFloat(getComputedStyle(stage).scrollMarginTop) || 0) +
      (parseFloat(getComputedStyle(scroller ?? e.ownerDocument.documentElement).scrollPaddingTop) ||
        0);
    return (
      stage.getBoundingClientRect().top -
      (scroller ? scroller.getBoundingClientRect().top : 0) +
      page().scrollTop -
      edge
    );
  };
  // The opening is the browser's own smooth scroll: it runs off the main thread, ends on the CSS snap point (`nodes.css`) and takes no
  // script per frame; under `prefers-reduced-motion` it is instant. `gliding` holds the turns of a wheel that follow the first (a notch's
  // tail, a trackpad's momentum) until the scroll has ended.
  let gliding = false;
  const glide = (to: number | 'stop') => {
    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = (reduced ? 'instant' : 'smooth') as ScrollBehavior;
    if (!reduced) {
      gliding = true;
      const land = () => {
        gliding = false;
        clearTimeout(timer);
        events().removeEventListener('scrollend', land);
      };
      const timer = setTimeout(land, 700);
      events().addEventListener('scrollend', land);
    }
    // The stop is where the stage's own snap and scroll margin put it: the browser finds it, the script measures nothing.
    if (to === 'stop') stop.scrollIntoView({ block: 'start', behavior });
    else win().scrollTo({ top: to, behavior });
  };
  // The wheel: one turn takes the opening to its end in one glide, and the turns that follow it (a notch's tail, a trackpad's momentum)
  // are held until it lands. Touch and the keyboard go through the CSS snap (`nodes.css`), which rests on the same two ends.
  e.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || stage.hidden) return;
      if (gliding) {
        event.preventDefault();
        return;
      }
      const to = deckWheelTarget(page().scrollTop, event.deltaY, stopTop());
      if (to === null) return;
      event.preventDefault();
      glide(to);
    },
    { passive: false },
  );
  let readingChange: DeckOptions['onReadingChange'];
  // `onReadingChange`: whether the first card's leading edge has scrolled out of the scroller, as on the native apps (`SuggestionStack.kt`,
  // `SuggestionStack.swift`), so a screen can change its toolbar while the cards are read. An observer on the stage's top mark says when it
  // crosses: nothing runs as the page scrolls. Leaving the page ends the reading.
  let reading = false;
  const tell = (now: boolean) => {
    if (now === reading) return;
    reading = now;
    void readingChange?.(now);
  };
  const sight =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(([entry]) => {
          if (!entry) return;
          const top = box()?.getBoundingClientRect().top ?? 0;
          tell(!stage.hidden && !entry.isIntersecting && entry.boundingClientRect.top < top);
        })
      : undefined;
  sight?.observe(marker);
  onCleanup(() => {
    sight?.disconnect();
    tell(false);
  });
  // A press on the first cover opens the deck the same way.
  const open = () => glide('stop');
  // `foldRequest`: a new value folds the deck back to its top, the way the page opened (the reading's close, a toolbar's button).
  let folds: number | null | undefined;
  bind(options, (given) => {
    readingChange = given.onReadingChange;
    if (folds !== undefined && (given.foldRequest ?? null) !== folds) glide(0);
    folds = given.foldRequest ?? null;
    heading.replaceChildren();
    if (given.heading != null) {
      insert(heading, given.heading);
    } else {
      const title = el('h1', '');
      const subtitle = el('p', '');
      title.textContent = given.greeting;
      subtitle.textContent = given.subtitle ?? '';
      subtitle.hidden = !given.subtitle;
      heading.append(title, subtitle);
    }
    bind(cards, (rows) => {
      const items = rows ?? [];
      list.replaceChildren();
      stage.hidden = items.length === 0;
      e.toggleAttribute('data-has-items', items.length > 0);
      onPage = items.length > 0;
      placeDeck();
      items.forEach((item, index) => {
        const row = el('div', 'bl-suggestion-item');
        row.style.setProperty('--deck-depth', String(Math.min(index, 2)));
        row.style.setProperty('--deck-row-end', String(index + 2));
        row.style.zIndex = String(items.length - index);
        const card = el('div', 'bl-suggestion-card');
        card.setAttribute('data-bloom-surface', '');
        card.setAttribute('role', 'article');
        const shell = el('div', 'bl-suggestion-shell');
        const crop = el('div', 'bl-suggestion-crop');
        const detail = el('div', 'bl-suggestion-detail');
        const choose = () => void given.onSelect(item.id);
        insert(detail, (given.detail ?? defaultDeckDetail)(item, choose));
        crop.appendChild(detail);
        shell.appendChild(crop);
        card.appendChild(shell);
        const summary = el(index === 0 ? 'button' : 'div', 'bl-suggestion-summary');
        insert(summary, (given.summary ?? defaultDeckSummary)(item));
        if (summary instanceof HTMLButtonElement) {
          summary.type = 'button';
          summary.setAttribute('aria-label', `${item.title}. ${item.body}`);
          summary.addEventListener('click', items.length === 1 ? choose : open);
        } else summary.setAttribute('aria-hidden', 'true');
        card.appendChild(summary);
        row.appendChild(card);
        list.appendChild(row);
      });
    });
  });
  return e;
}

// ---- EmptyView ------------------------------------------------------------------------------------

/** `EmptyView()`: a view that draws nothing (a branch with nothing to show, a closure that must return a view). It takes no room, and no gap in its stack. */
export function EmptyView(): BloomElement {
  const e: BloomElement = el('div', 'bl-empty-view');
  e.hidden = true;
  e.setAttribute('aria-hidden', 'true');
  return e;
}
