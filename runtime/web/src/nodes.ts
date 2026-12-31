// BloomUI on the DOM (ADR 0004): each node is a function that builds its element once. An
// argument is a value, or a getter where the view's body reads state, bound with one
// computation. Layout and paint are classes from Bloom's tokens (`bloom.css`). A node's own
// modifiers (`.title`, `.size`, `.trailing`…) are its element's `$own` handlers, which the
// modifier functions (`modifiers.ts`) call; a universal one applies to any element.

import { glass as makeGlass } from './glass';
import { Backdrop } from './backdrop';
import {
  afterMount,
  bind,
  bindClass,
  type Child,
  doc,
  el,
  insert,
  mountRegion,
  type Node,
  variant,
} from './core';
import { SPINNER_ICON_SIZE, sizeSpinnerGlyph, spinnerGlyph } from './spinner';
import { taker } from './environment';
import { marksAncestors } from './marks';
import { color, m$frame } from './modifiers';
import { GLYPHS } from './icons';
import { colors, iconSize, opacity as tokenOpacity, space } from './tokens.generated';
import { type Listbox, openListbox } from './listbox';
import {
  closeLayer,
  focusAfterStep,
  focusOnOpen,
  type Layer,
  mountSurface,
  unmountSurface,
  openLayer,
  restoreFocus,
} from './overlay';
import { bloomWord } from './bloom-words';
import { $v, context, onCleanup, type Value, callback, effect } from './reactive';
import { refusedLink } from './open-url';
import { columnFlow } from './grid-columns';
import { watchScrollEnd } from './list';
import { installSheetDrag } from './sheet-drag';
import { observeSheetKeyboard } from './sheet-detents';
import { observeDialogSize } from './dialog-size';
import {
  type DialogPlacement,
  type DialogPlacementMap,
  isSideSheet,
  type ResolvedDialogPlacement,
  resolveDialogPlacement,
  SIDE_SHEET_DURATION,
} from './dialog-placement';

/** An element a node built, with its own modifiers. */
export interface BloomElement extends HTMLElement {
  $own?: Record<string, (...args: never[]) => void>;
  /** A paint (background, glass, border) is applied: a padding after it wraps the element. */
  $painted?: boolean;
  /** The node's kind, when it takes a built-in environment value (`taker` in `modifiers.ts`). */
  $kind?: string;
  /** The control a layout wrapper holds (a padding after a paint): its chain's own modifiers reach it. */
  $control?: BloomElement;
  /** What it took from the environment, by own modifier: each stops when its chain names its own. */
  $inherited?: Record<string, () => void>;
  /** A `.onPress` of its own is on it (a `.onDoubleTap` then holds its single tap for the double-tap window). */
  $press?: boolean;
  /** Its `.hint`, and the names of its `.accessibilityAction`s in its chain's order: its description, in that order. */
  $hint?: string | null;
  $actions?: (string | null)[];
  /** A run of its text changed (`Text`'s runs): a `.contentTransition` draws it (`content-transition.ts`). */
  $text?: () => void;
  /** Its width as a share of what it is in changed (`m$frame`): the layer it is placed in gives it its column again (`m$layerAlignment`). */
  $shareChanged?: () => void;
  /** Its `transform`'s parts, written in one order (`m$offset`'s translate, then `m$rotation3DEffect`'s turn in depth). */
  $transform?: { offset?: string; turn3D?: string };
}

/** Gives `e` its own modifiers; a node of `kind` then takes the built-in values set above it. */
export function own(
  e: BloomElement,
  handlers: Record<string, (...args: never[]) => void>,
  kind?: string,
): BloomElement {
  e.$own = { ...e.$own, ...handlers };
  return kind === undefined ? e : taker(e, kind);
}

/** `Text` runs: strings, numbers, nested texts (spans), each a value or a getter. */
function runs(e: HTMLElement, parts: readonly Child[]): void {
  for (const part of parts) {
    if (typeof part === 'function') {
      const t = doc().createTextNode('');
      e.appendChild(t);
      bind(part as Value<unknown>, (v) => {
        t.data = v == null || v === false ? '' : String(v);
        (e as BloomElement).$text?.();
      });
    } else {
      insert(e, part);
    }
  }
}

function stack(axis: 'v' | 'h', children: readonly Child[]): BloomElement {
  const e: BloomElement = el('div', `bl-${axis}`);
  insert(e, children);
  // `.axis(.horizontal)`: the stack lays out along the other axis (a stack's own modifier, as in SwiftUI's `Layout`).
  e.$own = {
    axis: (v: Value<string>) =>
      bind(v, (a) => {
        e.classList.toggle('bl-h', a === 'horizontal');
        e.classList.toggle('bl-v', a !== 'horizontal');
      }),
    hoverHighlight: (active?: Value<boolean>) => hoverHighlight(e, active),
  };
  return taker(e, 'stack');
}

/**
 * `.hoverHighlight()` on a stack (Bloom's `SubtleHover`): the theme's wash (`--wash`) behind its children while a mouse is over it, faded in
 * over 150 ms; a finger hovers nothing. `.hoverHighlight(active)`: the wash while `active` is true (none: the pointer's), the pointer aside, so several views
 * light up together (every post of a thread while one of them is under the pointer). It is the shared interaction state's layer
 * (`nodes.css`, `docs/interaction-states.mdx`): no view of its own, over the stack's background and under its children.
 */
function hoverHighlight(e: BloomElement, active?: Value<boolean | null | undefined>): void {
  // None (no argument, or an optional that is none) is the pointer's wash; a Bool drives it.
  bind(active as Value<boolean | null | undefined>, (on) => {
    const driven = on != null;
    e.classList.toggle('bl-hover-wash', !driven);
    e.classList.toggle('bl-hover-wash-driven', driven);
    e.toggleAttribute('data-bl-washed', on === true);
  });
}

/** Children top to bottom. */
export function VStack(...children: Child[]): BloomElement {
  return stack('v', children);
}

/** Children side by side, in reading order. */
export function HStack(...children: Child[]): BloomElement {
  return stack('h', children);
}

/** Children over one another, later ones on top. */
export function ZStack(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-z');
  insert(e, children);
  e.$own = { hoverHighlight: (active?: Value<boolean>) => hoverHighlight(e, active) };
  return taker(e, 'zstack');
}

/**
 * Bloom's `Grid` (the legacy kit's `ResponsiveGrid`, Kotlin's `ResponsiveGrid.kt`): equal columns, as many as fit at
 * least `.minCellWidth` (320) wide `.spacing` (16) apart, at most `.columns` (2) and never more than it has cells, and one
 * full-width column on a window narrower than one cell. CSS's own grid does the count: `auto-fit` tracks whose least width
 * is the wider of the minimum and an equal share of `columns`, so a wider window never gives more than `columns`, and the
 * tracks a short grid leaves empty collapse. The cells fill rows, each at its own height at the top of its row; with
 * `.stretchItems()` each is drawn at its row's height. `.fixedColumns(n)` takes exactly `n` equal tracks across the whole
 * width instead, whatever the width and however many cells: a short row keeps each cell at its share and leaves the rest
 * of the row empty (a sidebar's pinned tiles, a picker's three across).
 */
export function Grid(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-grid');
  const s = e.style;
  s.display = 'grid';
  // A full width includes the grid's own padding, just as for a stack.
  s.boxSizing = 'border-box';
  s.setProperty('--bl-grid-columns', '2');
  s.setProperty('--bl-grid-min', '320px');
  s.setProperty('--bl-grid-gap', '16px');
  s.gap = 'var(--bl-grid-gap)';
  s.alignItems = 'start';
  s.gridTemplateColumns =
    'repeat(auto-fit, minmax(min(100%, max(var(--bl-grid-min), calc((100% - (var(--bl-grid-columns) - 1) * var(--bl-grid-gap)) / var(--bl-grid-columns)))), 1fr))';
  insert(e, children);
  return own(
    e,
    {
      columns: (v: Value<number>) =>
        bind(v, (n) =>
          s.setProperty('--bl-grid-columns', String(Math.max(1, Math.floor(Number(n) || 1)))),
        ),
      fixedColumns: (v: Value<number>) =>
        bind(v, (n) => {
          s.gridTemplateColumns = `repeat(${Math.max(1, Math.floor(Number(n) || 1))}, minmax(0, 1fr))`;
        }),
      minCellWidth: (v: Value<string | number>) =>
        bind(v, (w) => {
          const min = gridSpace(w);
          s.setProperty('--bl-grid-min', min ?? '320px');
        }),
      spacing: (v: Value<string | number>) =>
        bind(v, (g) => s.setProperty('--bl-grid-gap', gridSpace(g) ?? '16px')),
      stretchItems: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          s.alignItems = on ? 'stretch' : 'start';
        }),
      // `.flow(.columns)`: one stack per column, each taking every `columns`-th cell (`grid-columns.ts`); `.rows` the rows above.
      flow: (v: Value<string | null | undefined>) => {
        let stop: (() => void) | undefined;
        bind(v, (flow) => {
          stop?.();
          stop = flow === 'columns' ? columnFlow(e) : undefined;
        });
        onCleanup(() => stop?.());
      },
    },
    'grid',
  );
}

/** A grid's length: a space token (`md`), points, or a CSS length; a minimum that is no positive number is the default. */
function gridSpace(v: string | number | null | undefined): string | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? `${v}px` : undefined;
  const token = space[v];
  if (token !== undefined) return `${token}px`;
  return /^\d+(\.\d+)?$/.test(v) ? `${v}px` : v;
}

/** Takes the free space along its stack's axis. */
export function Spacer(): BloomElement {
  const e: BloomElement = el('div', 'bl-spacer');
  // The stacks above it fill a ZStack along their axis (`nodes.css`, `marks.ts`).
  marksAncestors(e);
  return e;
}

/**
 * A hairline between siblings. With a label (`Divider(Text("or"))`, "or continue with"), the label sits on the line, Bloom's
 * `body-medium` in the secondary text colour, 12 from the line on each side, as Android's `Divider(label)` draws it.
 */
export function Divider(label?: Child): BloomElement {
  const e: BloomElement = el('div', 'bl-divider');
  e.setAttribute('role', 'separator');
  if (label != null) {
    e.classList.add('bl-divider-labelled');
    const slot = el('span', 'bl-divider-label');
    insert(slot, label);
    e.append(el('span', 'bl-divider-line'), slot, el('span', 'bl-divider-line'));
  }
  return own(e, {
    // `.axis(.vertical)`: a line from top to bottom whatever stack it is in, `.horizontal` one across (Android's `Divider` `axis`); with
    // none it crosses its stack's axis (`nodes.css`).
    axis: (v: Value<string>) =>
      bind(v, (axis) => {
        if (axis === 'vertical' || axis === 'horizontal') e.dataset.axis = axis;
        else delete e.dataset.axis;
      }),
  });
}

/** Its children, in its parent's layout (`display: contents`). */
export function Group(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-group-contents');
  insert(e, children);
  return e;
}

/**
 * Text: its runs joined in order; a nested `Text` is an inline span. `.selectable()` lets the reader select and copy it wherever it
 * sits (inside a pressable row too), `.selectable(false)` keeps it out of a selection (a code line's number).
 */
export function Text(...parts: Child[]): BloomElement {
  const e: BloomElement = el('span', 'bl-text');
  runs(e, parts);
  return own(e, {
    selectable: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        const value = on === false ? 'none' : 'text';
        e.style.setProperty('user-select', value);
        e.style.setProperty('-webkit-user-select', value);
      }),
  });
}

/** React Native's own `Text`: no Bloom family or size, only what its chain names. */
export function RawText(...parts: Child[]): BloomElement {
  const e: BloomElement = el('span', 'bl-raw');
  runs(e, parts);
  return e;
}

/** The spinner's side and its words' size at each rung (`xl` draws `lg`'s). */
const LOADING_SIZES: Readonly<Record<string, { spinner: number; text: number }>> = {
  xs: { spinner: 16, text: 12 },
  sm: { spinner: 20, text: 13 },
  md: { spinner: 24, text: 15 },
  lg: { spinner: 44, text: 16 },
  xl: { spinner: 44, text: 16 },
};

/**
 * `Loading(text?)`, `ProgressView()`: Bloom's spinner (`spinner.ts`) in its tone's colour, the accent
 * unless `.tint` names another or `.foreground` colours it. `.style(.spinner)` (the default) centres
 * it in 16 of room with its words below, `.inline` puts the words beside it, `.top` is a band across
 * its container twice the spinner's height. An indeterminate progressbar to assistive technology.
 */
export function Loading(text?: Child): BloomElement {
  const e: BloomElement = el('div', 'bl-progress');
  const setStyle = variant(e, 'bl-progress-', 'spinner');
  const setTone = variant(e, 'bl-tone-', 'accent');
  e.setAttribute('role', 'progressbar');
  e.setAttribute('aria-busy', 'true');
  const glyph = spinnerGlyph(LOADING_SIZES.md!.spinner);
  e.appendChild(glyph);
  if (text !== undefined && text !== null) {
    const label = el('span', 'bl-progress-label');
    insert(label, text);
    e.appendChild(label);
  }
  const sized = (size: string | number) => {
    const rung = LOADING_SIZES[String(size)] ?? LOADING_SIZES.md!;
    sizeSpinnerGlyph(glyph, rung.spinner);
    e.style.setProperty('--bl-progress-side', `${rung.spinner}px`);
    e.style.setProperty('--bl-progress-text', `${rung.text}px`);
  };
  sized('md');
  return own(
    e,
    {
      size: (size: Value<string>) => bind(size, sized),
      style: setStyle,
      tint: setTone,
    },
    'loading',
  );
}

/**
 * `SpinnerIcon()`: the spinner's glyph alone, 26 square unless `.size` says (an icon rung or a
 * number), in the text's colour unless `.tint` names one.
 */
export function SpinnerIcon(): BloomElement {
  const e: BloomElement = el('span', 'bl-spinner-icon');
  e.setAttribute('aria-hidden', 'true');
  const glyph = spinnerGlyph(SPINNER_ICON_SIZE);
  e.appendChild(glyph);
  const sized = (size: string | number) => {
    const side = typeof size === 'number' ? size : Number(iconSize[size] ?? size);
    sizeSpinnerGlyph(glyph, Number.isFinite(side) && side > 0 ? side : SPINNER_ICON_SIZE);
  };
  return own(e, {
    size: (v: Value<string | number>) => bind(v, sized),
    tint: (v: Value<string>) =>
      bind(v, (c) => {
        if (c) e.style.color = colors[c] ?? c;
        else e.style.removeProperty('color');
      }),
  });
}

/**
 * A scrolling region; the page's own scroll restores where it was (the browser's `history`). `.restorationKey("feed")` keeps the
 * region's own offset by key with the history entry it is drawn under (`modifiers.ts`, `scroll-restoration.ts`).
 */
export function ScrollView(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-scroll');
  insert(e, children);
  marksAncestors(e);
  return own(e, {
    // `.onEndReached(load, threshold)`: once each time the end of its content comes within `threshold` viewports (2 by default) of what shows,
    // once for each length of the content (`list.ts`'s mark at the foot and its observer, as a `VirtualList`'s).
    onEndReached: (
      action: Value<(() => unknown) | null | undefined>,
      threshold?: Value<number | null | undefined>,
    ) => watchScrollEnd(e, action, threshold),
  });
}

/**
 * A button (`button/Button.web.tsx`): its content in a label, the material in its palette's fill
 * (`bl-button-<style>`, `bl-tone-<tone>`, `bl-button-<size>`, the generated paints). The glass
 * styles are the button on glass: a surface of its own, the neutral tone unless it names one.
 */
export function Button(...content: Child[]): BloomElement {
  return buttonNode(el('button', 'bl-button'), content);
}

/**
 * A button that is a link (`Button(…).link(href)`, the kit's `Button href`): the same button drawn on a real `<a>`, so the
 * browser shows the address on hover, opens it in a new tab on a middle click or a held key, and copies it from its menu.
 * An address with a scheme (`https:`) opens in a tab of its own; `none` is no link, and the anchor is then a button to
 * assistive technology and the keyboard. The compiler builds it in place of `Button` when the chain holds a `.link`.
 */
export function LinkButton(...content: Child[]): BloomElement {
  return buttonNode(el('a', 'bl-button'), content);
}

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function buttonNode(e: BloomElement, content: readonly Child[]): BloomElement {
  const anchor = e instanceof HTMLAnchorElement;
  if (!anchor) (e as HTMLButtonElement).type = 'button';
  // A disabled or busy link button opens nothing and presses nothing, as a disabled `<button>` does.
  else
    e.addEventListener('click', (event) => {
      if (e.getAttribute('aria-disabled') !== 'true' && !e.classList.contains('bl-loading')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    });
  const label = el('span', 'bl-button-label');
  insert(label, content);
  e.appendChild(label);
  const swap = (prefix: string) => {
    let current: string | null = null;
    return (v: string) => {
      if (current) e.classList.remove(`${prefix}${current}`);
      current = v;
      e.classList.add(`${prefix}${v}`);
    };
  };
  const setSize = swap('bl-button-');
  const setStyleClass = swap('bl-button-');
  const toneClass = swap('bl-tone-');
  const needPaint = context()?.buttonPaint;
  let style = 'solid';
  let tone = 'accent';
  const setTone = (value: string) => {
    tone = value;
    toneClass(value);
    needPaint?.(style, tone);
  };
  let toned = false;
  let glass = false;
  // `.linkTone(…)`, or a link on a plain button: Bloom's link action (`nodes.css`, `.bl-button-link`). A `.tint(…)` keeps its
  // own ink, as the kit's tone did over the link's.
  let linkTone: string | null = null;
  let href: string | null = null;
  let linkToneClass: string | null = null;
  const setLinkTone = (tone: string | null) => {
    if (linkToneClass) e.classList.remove(linkToneClass);
    linkToneClass = tone == null ? null : `bl-link-tone-${tone}`;
    if (linkToneClass) e.classList.add(linkToneClass);
  };
  const settleLink = () => {
    const link = style === 'plain' && (linkTone != null || (anchor && href != null));
    e.classList.toggle('bl-button-link', link);
    if (link && linkTone != null && !toned) setLinkTone(linkTone);
    else setLinkTone(null);
  };
  const setStyle = (v: string) => {
    style = v;
    setStyleClass(v);
    // One base (ADR 0015, the owner's rule of 2026-12-13): every Button but a plain one is Bloom's glass (`glass.ts`), the toolbar's, its
    // light rim the hairline; its style and tint only choose the glass's tint and the label's ink (`nodes.css`). A plain one has no base:
    // its glyph or label sits on what is under it (a group's island, a line of text).
    glass = v !== 'plain';
    makeGlass(e, glass);
    e.classList.toggle('bl-surface', glass);
    if (!toned) setTone(v === 'glass' ? 'neutral' : 'accent');
    else needPaint?.(style, tone);
    settleLink();
  };
  // `compact`, `regular` (every button's unless it says) or `large` (ADR 0015); glass never changes it. The older rungs (`xs` … `xl`) still draw.
  setSize('regular');
  // The implicit primary action is local to ordinary content. A floating
  // toolbar lends its material to commands until they leave the row.
  let requested: string | undefined;
  let inToolbar = false;
  const resolveStyle = () => {
    const base = requested ?? 'solid';
    const prominent =
      (requested === 'solid' || requested === 'glassProminent') && (!toned || tone !== 'neutral');
    const custom = e.classList.contains('bl-inverted') || e.classList.contains('bl-colors');
    const next = inToolbar && !prominent && !custom ? 'glass' : base;
    if (style !== next) setStyle(next);
  };
  setStyle('solid');
  // `.popOnActivate()`: a toggle's glyph pops when a press turns it on (the like's pop, `nodes.css`'s `.bl-button-pop`), never when its
  // state arrives on (a liked post's first render, a refetch) nor under reduced motion; turned off (an unlike, a like the server refused
  // and the write rolled back) it stops at rest.
  let pops = false;
  /** A press is waiting for what it brings: it found the toggle off. */
  let pressedOff = false;
  let selectedOn = false;
  e.addEventListener('click', () => {
    pressedOff = pops && !selectedOn;
  });
  const setSelected = (v: Value<boolean> = true) =>
    bind(v, (on) => {
      const was = selectedOn;
      selectedOn = !!on;
      e.setAttribute('aria-pressed', on ? 'true' : 'false');
      e.classList.toggle('bl-pressed', !!on);
      // No layout read restarts it: the class left when the toggle last turned off, so adding it starts the animation again.
      if (pops && on && !was && pressedOff && !reducedMotion()) {
        e.classList.add('bl-button-pop');
      } else if (!on) {
        e.classList.remove('bl-button-pop');
      }
      if (on !== was) pressedOff = false;
    });
  let stops = false;
  let stopping = false;
  const setStops = (on: boolean) => {
    stops = on;
    if (!on || stopping) return;
    stopping = true;
    e.addEventListener('click', (event) => {
      if (stops) event.stopPropagation();
    });
  };
  return own(
    e,
    {
      size: (v: Value<string>) => bind(v, setSize),
      decoration: (view: Child) => {
        let layer = e.querySelector<HTMLElement>(':scope > .bl-button-decoration');
        if (!layer) {
          layer = el('span', 'bl-button-decoration');
          layer.inert = true;
          layer.setAttribute('aria-hidden', 'true');
          e.insertBefore(layer, label);
        } else {
          layer.replaceChildren();
        }
        insert(layer, view);
      },
      style: (v: Value<string>) =>
        bind(v, (value) => {
          requested = value;
          resolveStyle();
        }),
      toolbarControl: (active: boolean) => {
        if (inToolbar === active) return;
        inToolbar = active;
        resolveStyle();
      },
      // `.tint(.inverse)`: the theme's text colour as the fill and its background as the label, in the scheme in scope (`.bl-inverted`,
      // the paint `.inverted()` draws too); any other tint is a tone's palette.
      tint: (v: Value<string>) => {
        toned = true;
        bind(v, (tint) => {
          e.classList.toggle('bl-inverted', tint === 'inverse');
          setTone(tint === 'inverse' ? 'neutral' : tint);
          if (inToolbar) resolveStyle();
        });
        settleLink();
      },
      // `.linkTone(.primary)`: a plain button drawn as a link, its ink the accent, the secondary text or the reading colour.
      linkTone: (v: Value<string | null | undefined>) =>
        bind(v, (tone) => {
          linkTone = tone ?? null;
          settleLink();
        }),
      ...(anchor
        ? {
            link: (v: Value<string | null | undefined>) =>
              bindHref(e, v, (address) => {
                href = address;
                settleLink();
              }),
          }
        : {}),
      shape: (v: Value<string>) => bindClass(e, 'bl-shape-', v),
      // The glyph rung is independent of the control's size. Keep the
      // value on the button so a label replaced by a signal inherits it too.
      iconSize: (v: Value<string | number>) =>
        bind(v, (size) => {
          const px = typeof size === 'number' ? size : Number(iconSize[size] ?? size);
          const valid = Number.isFinite(px) && px > 0;
          e.toggleAttribute('data-icon-size', valid);
          if (valid) e.style.setProperty('--bl-button-glyph', `${px}px`);
          else e.style.removeProperty('--bl-button-glyph');
        }),
      // `.iconOnly()`: the button's glyph is its size's (`docs/control-sizing.mdx`), whatever view draws it (a view of the program that holds an icon).
      iconOnly: (v: Value<boolean> = true) =>
        bind(v, (only) => e.classList.toggle('bl-button-icon-only', !!only)),
      // `.loading(busy)`: the content stays in place, unseen, under Bloom's spinner at the button's glyph size in its ink, and presses
      // are ignored (`nodes.css`, `.bl-loading`); the content keeps the button's size and its accessible name.
      loading: (v: Value<boolean>) =>
        bind(v, (on) => {
          e.toggleAttribute('aria-busy', !!on);
          e.classList.toggle('bl-loading', !!on);
          const spinner = e.querySelector(':scope > .bl-button-spinner');
          if (!on) spinner?.remove();
          else if (!spinner) {
            const layer = el('span', 'bl-button-spinner');
            layer.setAttribute('aria-hidden', 'true');
            layer.appendChild(spinnerGlyph(20));
            e.appendChild(layer);
          }
        }),
      // `.colors(background, foreground)`: a brand's own fill and label over the palette's, solid (`Button`'s `colors` on the flat material): the palette's variables
      // are the pair, and a press darkens it (`nodes.css`, `.bl-colors`).
      colors: (background: Value<string>, foreground: Value<string>) => {
        e.classList.add('bl-colors');
        if (inToolbar) resolveStyle();
        bind(background, (c) => e.style.setProperty('--bl-btn-bg', color(c) ?? ''));
        bind(foreground, (c) => e.style.setProperty('--bl-btn-fg', color(c) ?? ''));
      },
      // `.stopPropagation()`: the click goes no further than the button. A pressable around a button (a row's `.onPress`) never takes
      // its click anyway, with or without it (`inner-press.ts`); this keeps it from every other listener above too.
      stopPropagation: (v: Value<boolean> = true) => bind(v, (on) => setStops(!!on)),
      // `.selected(on)`: a toggle, on or off (a chip, a tab, a segment, a bell): announced as pressed, and drawn at the fill a press makes.
      // `.pressed(on)` is its older name.
      selected: setSelected,
      pressed: setSelected,
      popOnActivate: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          pops = !!on;
        }),
      // `.fullWidth()`: as wide as the stack it is in (`.frame(width: .full)`'s rule).
      fullWidth: (v: Value<boolean> = true) => {
        if ($v(v) !== false) m$frame(e, 'full');
      },
      // `.badge("HD")`: a few words on the button's top trailing corner (a toolbar glyph's quality, a count), the tint's capsule over its
      // glyph, a layer of the button (`nodes.css`, `.bl-button-badge`); none or empty takes it away. It is not part of the name.
      badge: (v: Value<string | number | null | undefined>) =>
        bind(v, (text) => {
          let badge = e.querySelector<HTMLElement>(':scope > .bl-button-badge');
          const shown = text != null && text !== '';
          if (!shown) {
            badge?.remove();
            e.classList.remove('bl-badged');
            return;
          }
          if (!badge) {
            badge = el('span', 'bl-button-badge');
            badge.setAttribute('aria-hidden', 'true');
            e.appendChild(badge);
          }
          badge.textContent = String(text);
          e.classList.add('bl-badged');
        }),
    },
    'button',
  );
}

/**
 * A link button's address: `href` while there is one (a new tab of its own for an address with a scheme); with none, the anchor
 * is a button to assistive technology and the keyboard (a tab stop, Enter and Space press it), as the `<button>` it stands for.
 */
function bindHref(
  e: BloomElement,
  v: Value<string | null | undefined>,
  settle: (href: string | null) => void,
): void {
  let keys = false;
  bind(v, (address) => {
    // A refused scheme (`javascript:`, `data:`, …: `refusedLink`) is no address at all.
    const href = address == null || address === '' || refusedLink(address) ? null : address;
    if (href == null) {
      e.removeAttribute('href');
      e.removeAttribute('target');
      e.removeAttribute('rel');
      e.setAttribute('role', 'button');
      e.tabIndex = 0;
      if (!keys) {
        keys = true;
        e.addEventListener('keydown', (event) => {
          if (e.hasAttribute('href') || (event.key !== 'Enter' && event.key !== ' ')) return;
          event.preventDefault();
          e.click();
        });
      }
    } else {
      e.setAttribute('href', href);
      e.removeAttribute('role');
      e.removeAttribute('tabindex');
      if (/^https?:/i.test(href)) {
        e.setAttribute('target', '_blank');
        e.setAttribute('rel', 'noopener noreferrer');
      } else {
        e.removeAttribute('target');
        e.removeAttribute('rel');
      }
    }
    settle(href);
  });
}

/** A switch over a binding `[get, set]` (`switch/Switch.tsx`): `get` is read where it is drawn. */
export function Toggle(binding: readonly [Value<boolean>, (on: boolean) => unknown]): BloomElement {
  // The pressable a column stretches (React Native's), the track at its start.
  const e: BloomElement = el('button', 'bl-switch');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('role', 'switch');
  const track = el('span', 'bl-switch-track bl-material');
  const thumb = el('span', 'bl-switch-thumb');
  track.appendChild(thumb);
  e.appendChild(track);
  let on = false;
  bind(binding[0], (v) => {
    on = !!v;
    e.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  e.addEventListener('click', () => {
    if (!(e as HTMLButtonElement).disabled) void binding[1](!on);
  });
  let tone: string | null = null;
  const setTone = (v: string) => {
    if (tone) e.classList.remove(`bl-tone-${tone}`);
    tone = v;
    e.classList.add(`bl-tone-${v}`);
  };
  setTone('accent');
  return own(
    e,
    {
      tint: (v: Value<string>) => bind(v, setTone),
      // `.thumbIcon(.play)`: a glyph in the knob (a player's autoplay switch), in the track's ink.
      thumbIcon: (glyph: Value<string | null | undefined>) =>
        bind(glyph, (path) => {
          thumb.replaceChildren();
          if (path) thumb.appendChild(Icon(path));
        }),
    },
    'toggle',
  );
}

/** A titled group of rows. */
export function GroupedSection(...children: Child[]): BloomElement {
  // As wide as it is offered, as the kit's section (a column's child, stretched) and a SwiftUI form's section are (`bl-wide`, `core.ts`).
  const e: BloomElement = el('section', 'bl-section bl-wide');
  // The rows' card: a surface one step up, in the material (`Card`, radius-28).
  const group = el('div', 'bl-grouped bl-surface bl-material');
  insert(group, children);
  e.appendChild(group);
  return own(e, {
    style: (mode: Value<'plain' | 'filled' | undefined>) =>
      bind(mode, (value) => {
        if (value) group.dataset.blSectionStyle = value;
        else delete group.dataset.blSectionStyle;
      }),
    separator: (mode: Value<'line' | 'space' | 'none'>) =>
      bind(mode, (value) => group.setAttribute('data-bl-separator', value)),
    title: (title: Value<string | null | undefined>) => {
      const h = el('h2', 'bl-section-title');
      bind(title, (t) => {
        h.textContent = t ?? '';
        h.hidden = t == null || t === '';
      });
      e.insertBefore(h, group);
    },
    // `.footerAction("See all", open)`: the card's last row, set apart as a row is: Bloom's one Button, plain and neutral, centred across it.
    footerAction: (label: Value<string>, given: () => unknown) => {
      const run = callback(given) ?? (() => undefined);
      const button = Button(Text(label));
      button.$own?.style?.('plain' as never);
      button.$own?.tint?.('neutral' as never);
      button.classList.add('bl-section-footer-action');
      button.addEventListener('click', () => void run());
      group.appendChild(button);
    },
    // `.caption("…")`: the note under the rows (a list's footer), as Android draws it: caption-1 in the secondary text, under the card.
    caption: (text: Value<string | null | undefined>) => {
      const p = el('p', 'bl-section-caption');
      bind(text, (t) => {
        p.textContent = t ?? '';
        p.hidden = t == null || t === '';
      });
      e.appendChild(p);
    },
  });
}

/** A row of a grouped section: its title, what it does, and a control at its end. */
export function GroupedSectionItem(title: Value<string>): BloomElement {
  const e: BloomElement = el('div', 'bl-item');
  const text = el('div', 'bl-item-text');
  const t = el('div', 'bl-item-title');
  let trailing: HTMLElement | null = null;
  let chevron: SVGSVGElement | null = null;
  let pressable = false;
  let disabled = false;
  let showChevron: boolean | undefined;
  let explicitLabel: string | null | undefined;
  let spokenValue: string | null | undefined;
  const updateAccessibility = () => {
    const namedRow = pressable || !trailing;
    const label = explicitLabel ?? (namedRow ? t.textContent : null);
    if (label == null) e.removeAttribute('aria-label');
    else e.setAttribute('aria-label', label);
    if (namedRow && spokenValue) e.setAttribute('aria-valuetext', spokenValue);
    else e.removeAttribute('aria-valuetext');
  };
  const updateChevron = () => {
    if (showChevron ?? pressable) {
      if (!chevron) {
        chevron = svg(Number(iconSize.sm), 24, GLYPHS.chevronRight ?? '');
        chevron.classList.add('bl-item-chevron');
        e.appendChild(chevron);
      }
    } else {
      chevron?.remove();
      chevron = null;
    }
  };
  bind(title, (v) => {
    t.textContent = v ?? '';
    updateAccessibility();
  });
  text.appendChild(t);
  e.appendChild(text);
  const lineLimit = (part: string, count: Value<number>) => {
    bind(count, (lines) => {
      e.style.setProperty(`--bl-item-${part}-lines`, String(lines));
      e.classList.toggle(`bl-item-${part}-unlimited`, lines === 0);
    });
  };
  return own(
    e,
    {
      didAddPress: () => {
        pressable = true;
        updateAccessibility();
        updateChevron();
        e.classList.toggle('bl-disabled', disabled);
      },
      // A disabled row fades only when it takes a press (the kit's `Pressable` branch); a row that does nothing (this device's
      // session, a method already in use) is only announced as disabled, at full ink.
      disabled: (value: Value<boolean> = true) =>
        bind(value, (d) => {
          disabled = !!d;
          e.setAttribute('aria-disabled', disabled ? 'true' : 'false');
          e.classList.toggle('bl-disabled', disabled && pressable);
        }),
      label: (value: Value<string | null | undefined>) =>
        bind(value, (label) => {
          explicitLabel = label;
          updateAccessibility();
        }),
      chevron: (value: Value<boolean> = true) =>
        bind(value, (visible) => {
          showChevron = visible;
          updateChevron();
        }),
      lines: (count: Value<number>) => lineLimit('title', count),
      descriptionLines: (count: Value<number>) => lineLimit('description', count),
      leadingView: (...views: Child[]) => {
        const leading = el('div', 'bl-item-leading');
        insert(leading, views);
        e.insertBefore(leading, text);
      },
      description: (description: Value<string | null | undefined>) => {
        const d = el('div', 'bl-item-description');
        bind(description, (v) => {
          d.textContent = v ?? '';
          d.hidden = v == null || v === '';
        });
        text.appendChild(d);
      },
      value: (value: Value<string | null | undefined>) => {
        const detail = el('span', 'bl-item-value');
        bind(value, (v) => {
          detail.textContent = v ?? '';
          detail.hidden = v == null || v === '';
          spokenValue = v;
          updateAccessibility();
        });
        e.insertBefore(detail, trailing ?? chevron);
      },
      trailing: (...controls: Child[]) => {
        trailing = el('div', 'bl-item-trailing');
        insert(trailing, controls);
        e.insertBefore(trailing, chevron);
        updateAccessibility();
      },
      wrapControl: (value: Value<boolean> = true) =>
        bind(value, (wraps) => e.classList.toggle('bl-item-wraps', wraps)),
      // `.destructive()`: an action that deletes or leaves (Sign out, Cancel the plan): its title in the error colour, as Android's
      // `GroupedSectionItem(destructive = true)` draws it.
      destructive: (value: Value<boolean> = true) =>
        bind(value, (on) => e.classList.toggle('bl-item-destructive', !!on)),
    },
    'groupedSectionItem',
  );
}

export { $v };

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * How much of an `EdgeScrim`'s colour survives down its ramp, 17 stops from its solid edge:
 * smoothstep, as Bloom's `EdgeScrim` draws it (`SCRIM_STOPS`, rounded to 4 places).
 */
const SCRIM_STOPS: readonly (readonly [number, number])[] = Array.from({ length: 17 }, (_, i) => {
  const t = i / 16;
  return [t, Math.round((1 - t * t * (3 - 2 * t)) * 1e4) / 1e4] as const;
});
/** The fill of the surface a scrim is drawn on: what a Bloom container publishes, else the page's. */
const SURFACE_FILL = 'var(--bloom-surface, var(--bloom-page))';
let scrims = 0;

/**
 * A colour token as a scrim's stops paint it: the colour (a role, the surface's fill) and the
 * opacity it is at (`primary/60`), which multiplies each stop's own, as an `rgba()` stop colour
 * does under Bloom's `stopOpacity`.
 */
function scrimColor(token: string | null | undefined): readonly [string, number] {
  if (token == null) return [SURFACE_FILL, 1];
  const [name, opacity] = token.split('/') as [string, string | undefined];
  const color = name === 'surfaceFill' ? SURFACE_FILL : (colors[name] ?? name);
  return [color, opacity === undefined ? 1 : Number(tokenOpacity[opacity] ?? opacity)];
}

/**
 * Bloom's `EdgeScrim`: its colour solid at `edge` and fading to nothing at the other edge, an
 * SVG gradient over its whole box as Bloom draws it on the web (the same stops, the colour and
 * its opacity apart). It stretches across its stack; its height is its `.frame(height:)`, and
 * it takes no presses. `.color(…)` names its colour; by default it is the surface's fill.
 */
export function EdgeScrim(edge: Value<string>): BloomElement {
  const e: BloomElement = el('div');
  e.style.setProperty('position', 'relative');
  e.style.setProperty('align-self', 'stretch');
  e.style.setProperty('pointer-events', 'none');
  const id = `bl-scrim-${++scrims}`;
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', '100%');
  s.setAttribute('height', '100%');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('style', 'position:absolute;inset:0');
  const gradient = doc().createElementNS(SVG_NS, 'linearGradient');
  gradient.setAttribute('id', id);
  gradient.setAttribute('x1', '0');
  gradient.setAttribute('x2', '0');
  const stops = SCRIM_STOPS.map(([offset]) => {
    const stop = doc().createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', String(offset));
    gradient.appendChild(stop);
    return stop;
  });
  const defs = doc().createElementNS(SVG_NS, 'defs');
  defs.appendChild(gradient);
  const rect = doc().createElementNS(SVG_NS, 'rect');
  for (const [k, v] of [
    ['x', '0'],
    ['y', '0'],
    ['width', '100%'],
    ['height', '100%'],
    ['fill', `url(#${id})`],
  ]) {
    rect.setAttribute(k as string, v as string);
  }
  s.append(defs, rect);
  e.appendChild(s);
  bind(edge, (v) => {
    const bottom = v === 'bottom';
    gradient.setAttribute('y1', bottom ? '1' : '0');
    gradient.setAttribute('y2', bottom ? '0' : '1');
  });
  const paint = (token: string | null | undefined) => {
    const [color, alpha] = scrimColor(token);
    stops.forEach((stop, i) => {
      stop.style.setProperty('stop-color', color);
      stop.setAttribute('stop-opacity', String((SCRIM_STOPS[i]?.[1] ?? 0) * alpha));
    });
  };
  paint(undefined);
  return own(e, { color: (v: Value<string>) => bind(v, paint) });
}

/** An SVG of one path: a glyph (`fill`) or a stroke. */
function svg(
  size: number,
  viewBox: number,
  path: Value<string>,
  stroke?: { color: string; width: number; linecap?: string; linejoin?: string },
): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', `0 0 ${viewBox} ${viewBox}`);
  s.setAttribute('fill', 'none');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  // A tab changing its fill updates just the path. The other glyphs
  // keep their painted SVG when the same selection signal invalidates them.
  bind(path, (next) => {
    if (p.getAttribute('d') !== next) p.setAttribute('d', next);
  });
  if (stroke) {
    p.setAttribute('stroke', stroke.color);
    p.setAttribute('stroke-width', String(stroke.width));
    p.setAttribute('stroke-linecap', stroke.linecap ?? 'round');
    p.setAttribute('stroke-linejoin', stroke.linejoin ?? 'round');
  } else {
    // Filled by the nonzero rule, as Bloom's glyphs are drawn (Material's slashed glyphs overlap their stroke) and as Android and
    // SwiftUI fill them.
    p.setAttribute('fill', 'currentColor');
  }
  s.appendChild(p);
  return s;
}

/**
 * A settings page's section (`settings-modal`'s `SettingsSection`): its title (and description)
 * above what it holds.
 */
export function SettingsSection(
  title: Value<string | null | undefined>,
  ...children: Child[]
): BloomElement {
  const e: BloomElement = el('div', 'bl-settings-section');
  const head = el('div', 'bl-ss-head');
  const text = el('div', 'bl-ss-text');
  const t = el('div', 'bl-ss-title');
  bind(title, (v) => {
    t.textContent = v ?? '';
    head.hidden = v == null || v === '';
  });
  text.appendChild(t);
  head.appendChild(text);
  e.appendChild(head);
  insert(e, children);
  return own(e, {
    description: (description: Value<string | null | undefined>) => {
      const d = el('div', 'bl-ss-description');
      bind(description, (v) => {
        d.textContent = v ?? '';
        d.hidden = v == null || v === '';
        if (v) head.hidden = false;
      });
      text.appendChild(d);
    },
    trailing: (node: Node) => {
      const at = el('div', 'bl-ss-trailing');
      insert(at, node);
      head.appendChild(at);
    },
  });
}

/**
 * A settings row's value (`settings-modal`'s `SettingsValueField`): a 32 tall field, 202 wide (180 in the narrow layout; it gives way to the row's title), corner 10,
 * 6 in, on the popover's fill, its text one line (4 in from the start) in the foreground, or in the muted colour while `.muted` (a value
 * not set yet); `.icon` a 20 glyph before it in the muted colour. The row it trails owns the press.
 */
export function SettingsValue(text: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-settings-value');
  const t = el('span', 'bl-settings-value-text');
  bind(text, (v) => {
    t.textContent = v ?? '';
  });
  e.appendChild(t);
  return own(e, {
    muted: (v: Value<boolean> = true) =>
      bind(v, (m) => e.classList.toggle('bl-settings-value-muted', !!m)),
    icon: (glyph: Value<string | null | undefined>) => {
      let mark: BloomElement | null = null;
      bind(glyph, (path) => {
        mark?.remove();
        mark = path ? Icon(path) : null;
        if (mark) {
          mark.classList.add('bl-settings-value-icon');
          e.insertBefore(mark, t);
        }
      });
    },
  });
}

/** `.size`'s side of a radio mark (the kit's `size`: 16 for `md`, 14 for `sm`). */
const RADIO_SIDES: Record<string, number> = { xs: 14, sm: 14, md: 16, lg: 20, xl: 20 };

/**
 * `RadioIndicator(selected)` (the kit's `radio-indicator`): the round mark of one choice among several, a picture inside the control
 * that chooses it (no role, no press of its own). Selecting it cross-fades the surface to the accent's gradient and grows its dot
 * (`radio-indicator.css`).
 */
export function RadioIndicator(selected: Value<boolean>): BloomElement {
  const e: BloomElement = el('span', 'bl-radio');
  e.setAttribute('aria-hidden', 'true');
  e.append(
    el('span', 'bl-radio-surface bl-material'),
    el('span', 'bl-radio-marked'),
    el('span', 'bl-radio-dot'),
  );
  bind(selected, (on) => e.toggleAttribute('data-selected', !!on));
  return own(e, {
    size: (v: Value<string>) =>
      bind(v, (rung) =>
        e.style.setProperty('--bl-radio-size', `${RADIO_SIDES[rung ?? 'md'] ?? 16}px`),
      ),
    disabled: (v: Value<boolean> = true) => bind(v, (d) => e.toggleAttribute('data-disabled', !!d)),
  });
}

/** An admonition (`admonition/Admonition.tsx`): its type's glyph, tint and edge, then its text. */
export function Admonition(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-admonition bl-material');
  e.appendChild(el('div', 'bl-adm-edge'));
  const row = el('div', 'bl-adm-row');
  const icon = el('div', 'bl-adm-icon');
  const content = el('div', 'bl-adm-content');
  const text = el('div', 'bl-adm-text');
  insert(text, children);
  content.appendChild(text);
  row.append(icon, content);
  e.appendChild(row);
  let type = '';
  const setType = (v: string) => {
    if (type) e.classList.remove(`bl-admonition-${type}`);
    type = v;
    e.classList.add(`bl-admonition-${v}`);
    icon.replaceChildren(svg(20, 24, GLYPHS[v] ?? GLYPHS.info ?? ''));
  };
  setType('info');
  return own(
    e,
    {
      style: (v: Value<string>) => bind(v, setType),
      size: (v: Value<string>) => bindClass(e, 'bl-adm-', v),
    },
    'admonition',
  );
}

const CHECK_PATH =
  'M4 7.7002L6.64645 10.3466C6.84171 10.5419 7.15829 10.5419 7.35355 10.3466L12 5.7002';
const DASH_PATH = 'M4.5 8H8H11.5';

/** A checkbox (`checkbox/Checkbox.tsx`, md) over a binding, with its label beside the box. */
export function Checkbox(
  binding: readonly [Value<boolean>, (on: boolean) => unknown],
  label?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-checkbox');
  e.setAttribute('role', 'checkbox');
  e.tabIndex = 0;
  const ring = el('div', 'bl-cb-ring');
  const box = el('div', 'bl-cb-box bl-material');
  ring.appendChild(box);
  e.appendChild(ring);
  const text = el('div', 'bl-cb-text');
  if (label !== undefined) {
    const l = el('div', 'bl-cb-label');
    bind(label, (v) => {
      l.textContent = v ?? '';
      if (v) e.setAttribute('aria-label', v);
    });
    text.appendChild(l);
  }
  e.appendChild(text);
  let on = false;
  let indeterminate = false;
  const draw = () => {
    e.setAttribute('aria-checked', indeterminate ? 'mixed' : on ? 'true' : 'false');
    box.replaceChildren(
      ...(indeterminate
        ? [svg(16, 16, DASH_PATH, { color: 'var(--bl-cb-mark)', width: 2 })]
        : on
          ? [svg(16, 16, CHECK_PATH, { color: 'var(--bl-cb-mark)', width: 2 })]
          : []),
    );
  };
  bind(binding[0], (v) => {
    on = !!v;
    draw();
  });
  let readOnly = false;
  const toggle = () => {
    if (readOnly || e.getAttribute('aria-disabled') === 'true') return;
    void binding[1](!on);
  };
  e.addEventListener('click', toggle);
  e.addEventListener('keydown', (event) => {
    if (event.key === ' ') {
      event.preventDefault();
      toggle();
    }
  });
  return own(
    e,
    {
      description: (description: Value<string | null | undefined>) => {
        const d = el('div', 'bl-cb-description');
        bind(description, (v) => {
          d.textContent = v ?? '';
          d.hidden = v == null || v === '';
        });
        text.appendChild(d);
      },
      size: (v: Value<string>) => bindClass(e, 'bl-cb-', v),
      tint: (v: Value<string>) => bindClass(e, 'bl-tone-', v),
      readOnly: (v: Value<boolean> = true) =>
        bind(v, (r) => {
          readOnly = !!r;
          e.toggleAttribute('aria-readonly', readOnly);
          e.tabIndex = readOnly ? -1 : 0;
        }),
      indeterminate: (v: Value<boolean> = true) =>
        bind(v, (i) => {
          indeterminate = !!i;
          draw();
        }),
    },
    'checkbox',
  );
}

const CHEVRON_PATH = 'M4 7L7.29289 10.2929C7.68342 10.6834 8.31658 10.6834 8.70711 10.2929L12 7';

/**
 * A settings row's select (`select/Select.web.tsx`'s trigger): a pill with the chosen value and
 * a chevron. Its list is the platform's own (a `<select>` over the pill, the control assistive
 * technology and the keyboard reach) until Bloom's menu is drawn on the DOM.
 */
export function SettingsSelect(
  label: Value<string>,
  binding: readonly [Value<string>, (value: string) => unknown],
  options: Value<readonly { readonly value: string; readonly label: string }[]>,
): BloomElement {
  // The trigger (`SelectTrigger`): a button that toggles the list, its field inside it.
  const e: BloomElement = el('button', 'bl-select');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('aria-haspopup', 'listbox');
  e.setAttribute('aria-expanded', 'false');
  const field = el('span', 'bl-select-field bl-material');
  const value = el('span', 'bl-select-value');
  field.append(value, svg(18, 16, CHEVRON_PATH, { color: 'var(--bl-select-chevron)', width: 2 }));
  e.append(field);
  bind(label, (l) => e.setAttribute('aria-label', l));
  let current = '';
  let list: readonly { readonly value: string; readonly label: string }[] = [];
  const show = () => {
    value.textContent = list.find((o) => o.value === current)?.label ?? '';
  };
  bind(options, (o) => {
    list = o;
    show();
  });
  bind(binding[0], (v) => {
    current = v;
    show();
  });
  let open: Listbox | null = null;
  let keyboard = false;
  const close = () => {
    open?.close();
    open = null;
    e.setAttribute('aria-expanded', 'false');
  };
  const openList = (fromKeyboard: boolean) => {
    if (open) return;
    open = openListbox({
      anchor: e,
      label: e.getAttribute('aria-label') ?? '',
      options: list,
      selected: current,
      keyboard: fromKeyboard,
      choose: (v) => void binding[1](v),
      dismiss: close,
    });
    e.setAttribute('aria-expanded', 'true');
  };
  // A dropdown trigger toggles. Enter and Space press it (a keyboard open focuses the list);
  // ArrowDown and ArrowUp open it too, and move focus into a list the pointer opened.
  e.addEventListener('click', () => {
    const fromKeyboard = keyboard;
    keyboard = false;
    if (open) close();
    else openList(fromKeyboard);
  });
  e.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (!open) keyboard = true;
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (open) open.focus();
    else openList(true);
  });
  onCleanup(close);
  return own(
    e,
    {
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          (e as HTMLButtonElement).disabled = !!d;
          e.classList.toggle('bl-disabled', !!d);
          if (d) close();
        }),
      size: (v: Value<string>) => bindClass(e, 'bl-select-', v),
    },
    'settingsSelect',
  );
}

/**
 * A glyph of Bloom's set (`Icon(.edit)` is `Icon(GlyphMetaEditprism)`, its path from `glyphs`), in the current foreground, at an icon size
 * (md, 20). It is decorative, hidden from assistive technology, unless `.label("…")` names it: then it is an image of that name.
 */
export function Icon(glyph: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-icon');
  e.setAttribute('aria-hidden', 'true');
  e.appendChild(svg(24, 24, glyph));
  const sized = (size: string | number) => {
    const px = typeof size === 'number' ? size : (iconSize[size] ?? Number(size));
    e.style.setProperty('--bl-icon', `${px}px`);
  };
  const label = (name: string | null | undefined) => {
    if (name) {
      e.removeAttribute('aria-hidden');
      e.setAttribute('role', 'img');
      e.setAttribute('aria-label', name);
    } else {
      e.setAttribute('aria-hidden', 'true');
      e.removeAttribute('role');
      e.removeAttribute('aria-label');
    }
  };
  return own(e, {
    size: (v: Value<string | number>) => bind(v, sized),
    label: (v: Value<string | null | undefined>) => bind(v, label),
  });
}

/** A dialog's button (Bloom's `DialogAction`, the spec's `dialogButton`). */
interface DialogButton {
  readonly label: string;
  readonly color?: 'default' | 'secondary' | 'cancel' | 'destructive';
  readonly onPress?: () => unknown;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly shouldCloseOnPress?: boolean;
  readonly initialFocus?: boolean;
  readonly testID?: string;
}

/** `ACTION_APPEARANCE`: each colour's button style and tone; `secondary` is the toolbar's glass Button in the neutral tone. */
const ACTION_APPEARANCE: Readonly<Record<string, readonly [string, string]>> = {
  default: ['solid', 'accent'],
  secondary: ['glass', 'neutral'],
  cancel: ['subtle', 'neutral'],
  destructive: ['solid', 'danger'],
};

let dialogIds = 0;

/**
 * `Dialog(content)` (Bloom's `Dialog`, `dialog/Dialog.web.tsx`): a modal card centred over the
 * page, presented while its binding holds (`.presented($open)`). In the flow it is nothing (an
 * anchor that takes no space); open, it is a layer at the end of the body (`overlay.ts`): the
 * backdrop (the page frosted and dimmed), and the panel, Bloom's floating material, with its
 * header (`.topToolbar(TopToolbar(…))`: Bloom's one toolbar, ending with the close, a large title
 * collapsing into it as the body scrolls) and the content, which scrolls inside the panel's height cap.
 *
 * The page under it is inert and still; Escape (not an IME's), the close button and a press on
 * the backdrop (`.dismissOnBackdrop(false)` turns that off) write the binding false; focus moves
 * into the panel and back to the opener when it closes. The compiler passes a builder for the
 * content. Keep its work alive through the exit and a reversal, just as for a sheet.
 */
export function Dialog(...content: Child[] | [() => Child]): BloomElement {
  const build = content[0];
  // A hand-built node or a reactive value is already a child, including a branded getter.
  if (typeof build !== 'function' || '$r' in build) return dialogSurface(content as Child[]);
  const scope = context();
  // The toolbar can move this slot. Read its parent at presentation, after all the modifiers.
  const slot = doc().createTextNode('');
  return dialogSurface([slot], () =>
    mountRegion(build, slot.parentElement!, scope ?? undefined, slot),
  );
}

/** A dialog's anchor, and the view it is presented from when the anchor is not in the page (`.dialog($open, Dialog(…))`, `modifiers.ts`). */
export interface DialogAnchor extends BloomElement {
  $source?: HTMLElement;
}

/** Sheet and Dialog share the same layer, focus restoration and dismissal lifecycle. */
export function dialogSurface(
  content: readonly Child[],
  mountBody?: (root: HTMLElement, panel: HTMLElement, inner: HTMLElement) => () => void,
  transition?: (panel: HTMLElement, show: boolean) => Animation | undefined,
): BloomElement {
  let releaseBody: (() => void) | undefined;
  const anchor: BloomElement = el('div', 'bl-dialog-anchor');
  const id = `bl-dialog-${++dialogIds}`;
  const root = el('div', 'bl-dialog-root');
  const palette = context()?.palette;
  if (palette)
    bind(palette, (name) => {
      root.dataset.bloomDomPalette = name;
    });
  // The backdrop is Bloom's one (`backdrop.ts`), a button: "Dismiss <the dialog's name>".
  const backdrop = Backdrop(undefined, 'bl-dialog-backdrop');
  const panel = el('div', 'bl-dialog');
  makeGlass(panel, true, 'overlay');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.tabIndex = -1;
  const body = el('div', 'bl-dialog-body');
  const inner = el('div', 'bl-dialog-content');
  insert(inner, content);
  body.appendChild(inner);
  panel.appendChild(body);
  root.append(backdrop, panel);

  let binding: readonly [Value<boolean>, (value: boolean) => unknown] | null = null;
  let dismissOnBackdrop = true;
  let onDismissed: (() => unknown) | null = null;
  let open = false;
  let generation = 0;
  let leaving: ReturnType<typeof setTimeout> | null = null;
  /** What a closing action runs once the dialog has closed (`DialogContext.close(cb)`). */
  let afterExit: (() => unknown)[] = [];
  /** The action that asks for the initial focus (`DialogAction.initialFocus`). */
  let initial: HTMLElement | null = null;
  const dismiss = () => binding?.[1](false);
  const layer: Layer = { root, panel, dismiss, children: new Set() };
  /** `.presentAt(base, { md: … })`, when the dialog says where it presents (`dialog-placement.ts`); none is the centred card. */
  let placing:
    | readonly [Value<DialogPlacement>, Value<DialogPlacementMap | null | undefined> | undefined]
    | null = null;
  /** The placement this opening resolved, kept through its exit. */
  let placed: ResolvedDialogPlacement | null = null;
  /** `.detached()`: presented from the bottom, it floats above the window's safe area with the gutters beside it (`dialog.css`'s `bl-sheet-detached`). */
  let detached = false;
  const detach = () => root.classList.toggle('bl-sheet-detached', detached && placed === 'bottom');
  /** The bottom sheet's grabber (its first row) and its drag, while the dialog presents from the bottom. */
  let grabber: HTMLElement | null = null;
  let removeDrag: (() => void) | null = null;
  /** Where the dialog is presented from: its anchor, or the view `.dialog(…)` presents it from while the anchor is not in the page. */
  // A standalone dialog mounts its anchor. A modifier can instead have a host,
  // or be attached to a region with no single element to wait for.
  const presenter = () =>
    anchor.isConnected || !('$source' in anchor) ? anchor : (anchor as DialogAnchor).$source;
  const source = (): HTMLElement => presenter() ?? anchor;
  // Where this opening presents: resolved against the window now and kept until the dialog has gone. From the bottom it is Bloom's bottom
  // sheet (its rules, `dialog.css`), the grabber its first row and a pull down on it closing it, unless a press beside it may not
  // (`.dismissOnBackdrop(false)`: a pull is a dismissal too); on a side, the side sheet (`[data-placement]`).
  const place = () => {
    if (!placing) return;
    const win = doc().defaultView;
    const direction = (source().closest('[dir]') ?? doc().documentElement).getAttribute('dir');
    placed = resolveDialogPlacement(
      $v(placing[0]),
      $v(placing[1]),
      win?.innerWidth ?? 0,
      direction === 'rtl',
    );
    root.dataset.placement = placed;
    const bottom = placed === 'bottom';
    root.classList.toggle('bl-sheet-root', bottom);
    root.classList.toggle('bl-bottom-sheet-root', bottom);
    detach();
    if (bottom && !grabber) {
      grabber = el('div', 'bl-top-toolbar-grabber bl-dialog-grabber');
      grabber.setAttribute('aria-hidden', 'true');
      panel.prepend(grabber);
      removeDrag = installSheetDrag(panel, grabber, () => !dismissOnBackdrop, dismiss);
    } else if (!bottom && grabber) {
      removeDrag?.();
      grabber.remove();
      grabber = null;
      removeDrag = null;
    }
  };
  // A screen's top toolbar in the dialog is the dialog's chrome and ends with its close, as a sheet's does: the content is built before the dialog
  // (`Dialog(content)`), out of reach of what the dialog could provide, so the dialog gives the close to each screen's toolbar when it opens and when a
  // screen comes in while it is open (`hostClose`, `top-toolbar.ts`). A toolbar of a screen inside another screen's is that screen's, not the dialog's.
  // A media's toolbar in the dialog (`.presentation(.media)`, a story's head) ends with the dialog's close too, drawn as the media's own.
  const closeToolbars = () => {
    for (const bar of inner.querySelectorAll<BloomElement>('.bl-top-toolbar, .bl-media-toolbar')) {
      const outer = bar.parentElement?.closest('.bl-top-toolbar-viewport');
      if (outer && panel.contains(outer)) continue;
      (bar.$own?.hostClose as ((close: () => unknown) => void) | undefined)?.(dismiss);
    }
  };
  // Follow the focused control, not each content update. A step can replace it
  // without closing the dialog. A live text field keeps its focus and selection.
  let focused: Element | null = null;
  panel.addEventListener(
    'focusin',
    (event) => {
      focused = event.target instanceof Element && event.target !== panel ? event.target : null;
    },
    true,
  );
  const screensComing =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver(() => {
          closeToolbars();
          if (!focused || panel.contains(focused)) return;
          focused = null;
          focusAfterStep(layer);
        });

  let stopSizing: (() => void) | undefined;
  let stopKeyboard: (() => void) | undefined;
  const show = () => {
    generation++;
    if (leaving !== null) clearTimeout(leaving);
    leaving = null;
    root.classList.remove('bl-leaving');
    backdrop.inert = false;
    panel.inert = false;
    panel.removeAttribute('aria-hidden');
    layer.opener = doc().activeElement;
    releaseBody ??= mountBody?.(root, panel, inner);
    place();
    stopKeyboard?.();
    stopKeyboard = placed === 'bottom' ? observeSheetKeyboard(root) : undefined;
    // Inside the view that gives the dialog's place its theme, so the theme cascades to it (`mountSurface`).
    mountSurface(root, source());
    openLayer(layer);
    transition?.(panel, true);
    body.scrollTop = 0;
    closeToolbars();
    screensComing?.observe(inner, { childList: true, subtree: true });
    if (!isSideSheet(placed)) stopSizing = observeDialogSize(panel, inner);
    focusOnOpen(panel, initial);
  };
  // Cached branches can share a binding. Only a mounted presenter can take
  // the page's keyboard and scrolling. Initial bindings run before insertion.
  let requested = false;
  let attachment: MutationObserver | undefined;
  const present = () => {
    if (
      requested &&
      presenter()?.isConnected === false &&
      typeof MutationObserver !== 'undefined'
    ) {
      // A child dialog can be cached inside its parent's detached content.
      if (!attachment) {
        attachment = new MutationObserver(present);
        attachment.observe(doc().body, { childList: true, subtree: true });
      }
      return;
    }
    attachment?.disconnect();
    attachment = undefined;
    if (requested === open) return;
    open = requested;
    if (open) show();
    else hide();
  };
  // A dismissal (the binding turned false): the layer closes, the card fades out, then
  // `onDismissed`, as Bloom's `DialogView` calls it.
  const hide = () => {
    const closing = ++generation;
    screensComing?.disconnect();
    focused = null;
    stopSizing?.();
    stopSizing = undefined;
    closeLayer(layer);
    restoreFocus(layer.opener ?? null, root);
    layer.opener = null;
    // A departing surface is still visible for its animation. Its fields must
    // leave keyboard navigation and the accessibility tree immediately.
    backdrop.inert = true;
    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    // Bloom's centred card fades out in 150 ms (`CENTER_FADE_OUT_DURATION`), taking no input
    // (inline, over the one `mountSurface` may have set).
    root.classList.add('bl-leaving');
    root.style.pointerEvents = 'none';
    const finish = () => {
      if (closing !== generation || open || !root.isConnected) return;
      leaving = null;
      stopKeyboard?.();
      stopKeyboard = undefined;
      unmountSurface(root);
      releaseBody?.();
      releaseBody = undefined;
      onDismissed?.();
      // Then each closing action's own work, in the order they were pressed.
      const queued = afterExit;
      afterExit = [];
      for (const run of queued) {
        try {
          void run();
        } catch (error) {
          globalThis.console?.error('Dialog close callback error:', error);
        }
      }
    };
    const motion = transition?.(panel, false);
    if (motion) void motion.finished.then(finish, finish);
    // A side sheet slides back out over its 280 ms (`dialog.css`); the card and the bottom sheet are gone in 150.
    else leaving = setTimeout(finish, isSideSheet(placed) ? SIDE_SHEET_DURATION : 150);
  };
  // The view going away is no dismissal: the layer and its root go, the page gets its inertness,
  // scroll and keys back, and `onDismissed` is not called (its binding never turned false).
  onCleanup(() => {
    requested = false;
    attachment?.disconnect();
    screensComing?.disconnect();
    stopSizing?.();
    stopSizing = undefined;
    stopKeyboard?.();
    stopKeyboard = undefined;
    if (leaving !== null) clearTimeout(leaving);
    leaving = null;
    if (open) {
      closeLayer(layer, false);
      restoreFocus(layer.opener ?? null, root);
      layer.opener = null;
    }
    unmountSurface(root);
    releaseBody?.();
    releaseBody = undefined;
    removeDrag?.();
    removeDrag = null;
  });

  backdrop.addEventListener('click', () => {
    if (dismissOnBackdrop) dismiss();
  });
  // Its name follows the dialog's label (`dismissNamed`), else it is "Dismiss dialog"
  // (`dismissDialog`): a title does not name it, as on Bloom's web Dialog.
  let label: string | null = null;
  const named = () => {
    backdrop.setAttribute(
      'aria-label',
      label ? bloomWord('dismissName', { name: label }) : bloomWord('dismissDialog'),
    );
  };
  effect(named);

  // `.topToolbar(TopToolbar(title)…)`: the dialog's header is Bloom's one TopToolbar, the one screens and sheets draw (toolbar contract §5): the
  // content becomes the toolbar's screen in the dialog's body, which scrolls it under the toolbar's edge; the toolbar ends with the dialog's close
  // (`closeToolbars`), and a large title (`.titleDisplay(.large)`) is the screen's first row, collapsing into the bar as it scrolls. `modifiers.ts`
  // builds the toolbar (from the old `{ title, largeTitle }` too) and hands the screen's builder, so this module draws no header of its own.
  const header = (
    bar: BloomElement,
    attach: (node: globalThis.Node[], value: BloomElement) => BloomElement,
  ) => {
    const screen = attach(Array.from(inner.childNodes), bar);
    inner.replaceChildren(screen);
    panel.classList.add('bl-dialog-headed');
    // The toolbar's title names the dialog.
    const name = bar.querySelector<HTMLElement>('.bl-top-toolbar-title-name');
    if (name) {
      name.id = `${id}-title`;
      panel.setAttribute('aria-labelledby', name.id);
    }
  };

  // A title over a message that is shown is closer to it (`dialog.css`).
  const titleOverMessage = () => {
    const title = inner.querySelector(':scope > .bl-dialog-chrome-title');
    const message = title?.nextElementSibling;
    title?.classList.toggle(
      'bl-dialog-title-over-message',
      !!message?.classList.contains('bl-dialog-message') && !(message as HTMLElement).hidden,
    );
  };
  /** A text of the dialog's chrome, made once, before `before` in the content. */
  const chrome = (
    tag: 'h2' | 'p',
    cls: string,
    elementId: string,
    before: globalThis.Node | null,
  ) => {
    const t = el(tag, cls);
    t.id = elementId;
    inner.insertBefore(t, before);
    return t;
  };
  // An action (`ActionButton`): Bloom's own Button, full width at `lg`, in its colour's recipe.
  // A press closes the dialog and runs the action once it has closed, unless the action says
  // otherwise (`shouldCloseOnPress: false`), when it runs at once. A loading one takes no press.
  const actionButton = (action: DialogButton): BloomElement => {
    const button = Button(Text(action.label));
    const [style, tone] = ACTION_APPEARANCE[action.color ?? 'default'] ?? ['solid', 'accent'];
    button.$own?.size?.('lg' as never);
    button.$own?.style?.(style as never);
    button.$own?.tint?.(tone as never);
    button.classList.add('bl-dialog-action');
    button.setAttribute('aria-label', action.label);
    if (action.testID) button.setAttribute('data-testid', action.testID);
    if (action.disabled) (button as HTMLButtonElement).disabled = true;
    if (action.loading) button.$own?.loading?.(true as never);
    if (action.initialFocus) initial = button;
    button.addEventListener('click', () => {
      if (action.loading || (button as HTMLButtonElement).disabled) return;
      if (action.shouldCloseOnPress === false) {
        void action.onPress?.();
        return;
      }
      if (action.onPress) afterExit.push(action.onPress);
      dismiss();
    });
    return button;
  };

  return own(anchor, {
    presented: (b: readonly [Value<boolean>, (value: boolean) => unknown]) => {
      binding = b;
      bind(b[0], (v) => {
        if (requested === !!v) return;
        requested = !!v;
        afterMount(present);
      });
    },
    topToolbar: header,
    // `.detached()`: a dialog presented from the bottom floats above the window's safe area, every corner round and gutters beside it, as a
    // detached `BottomSheet` does; the other placements are as they were.
    detached: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        detached = on !== false;
        detach();
      }),
    // `.presentAt(.bottom, { md: .right })`: where the dialog presents, from each breakpoint up (`dialog-placement.ts`).
    presentAt: (
      base: Value<DialogPlacement>,
      from?: Value<DialogPlacementMap | null | undefined>,
    ) => {
      placing = [base, from];
    },
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        label = l ?? null;
        if (l == null) panel.removeAttribute('aria-label');
        else panel.setAttribute('aria-label', l);
        named();
      }),
    frame: (v: Value<{ readonly width?: string | number; readonly maxWidth?: string | number }>) =>
      bind(v, (f) => {
        const len = (x: string | number | undefined) =>
          x === undefined ? '' : typeof x === 'number' || /^\d+(\.\d+)?$/.test(x) ? `${x}px` : x;
        const width = len(f?.width);
        if (width) panel.style.setProperty('--bl-dialog-width', width);
        else panel.style.removeProperty('--bl-dialog-width');
        // Each placement has its own CSS default when a frame omits the cap.
        const max = len(f?.maxWidth);
        if (max) panel.style.setProperty('--bl-dialog-max-width', max);
        else panel.style.removeProperty('--bl-dialog-max-width');
      }),
    padding: (v: Value<string | number>) =>
      bind(v, (p) => {
        const px = typeof p === 'number' ? p : Number(space[p] ?? p);
        panel.style.setProperty('--bl-dialog-padding', `${px}px`);
      }),
    // The room the card keeps from the window's sides (Bloom's `minSideGutter`, 20 by default). With none the card reaches the window's edges, and its corners are
    // the window's (none): the concentric radius of a card 0 in from a square edge.
    sideGutter: (v: Value<string | number>) =>
      bind(v, (g) => {
        const px = typeof g === 'number' ? g : Number(space[g] ?? g);
        const gutter = Number.isFinite(px) ? px : 20;
        root.style.setProperty('--bl-dialog-gutter', `${gutter}px`);
        root.toggleAttribute('data-edge', gutter === 0);
      }),
    // The card's tallest, a share of the window's height (90 % by default).
    maxHeightRatio: (v: Value<number>) =>
      bind(v, (ratio) => {
        const r = Number(ratio);
        if (Number.isFinite(r) && r > 0)
          panel.style.setProperty('--bl-dialog-max-height', `${Math.min(r, 1) * 100}dvh`);
        else panel.style.removeProperty('--bl-dialog-max-height');
      }),
    // `.scrollable()`: content taller than the dialog scrolls in its body (the body's own `overflow-y: auto`, which a dialog has unless it says
    // `.scrollable(false)`: then what does not fit is cut at the dialog's edge).
    scrollable: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        if (on === false) body.style.overflowY = 'hidden';
        else body.style.removeProperty('overflow-y');
      }),
    dismissOnBackdrop: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        dismissOnBackdrop = d !== false;
        (backdrop as HTMLButtonElement).disabled = !dismissOnBackdrop;
      }),
    onDismissed: (fn: () => unknown) => {
      onDismissed = callback(fn) ?? null;
    },
    // `DialogContent`'s declarative chrome: the title and the message over the content, the
    // action row under it.
    // `.illustration(view)`: the art above the title (two pictures and a chevron, a picture with a badge), centred, first in the body whatever
    // the order of the chain.
    illustration: (view: Child) => {
      const art = el('div', 'bl-dialog-art');
      inner.insertBefore(art, inner.firstChild);
      insert(art, view);
    },
    title: (v: Value<string | null | undefined>) => {
      const art = inner.querySelector(':scope > .bl-dialog-art');
      const t = chrome(
        'h2',
        'bl-dialog-chrome-title',
        `${id}-heading`,
        art ? art.nextSibling : inner.firstChild,
      );
      titleOverMessage();
      bind(v, (text) => {
        t.textContent = text ?? '';
        t.hidden = !text;
        panel.classList.toggle('bl-dialog-titled', !!text);
        if (text && !panel.hasAttribute('aria-labelledby'))
          panel.setAttribute('aria-labelledby', t.id);
      });
    },
    message: (v: Value<string | null | undefined>) => {
      const after =
        inner.querySelector(':scope > .bl-dialog-chrome-title') ??
        inner.querySelector(':scope > .bl-dialog-art');
      const m = chrome(
        'p',
        'bl-dialog-message',
        `${id}-message`,
        after ? after.nextSibling : inner.firstChild,
      );
      bind(v, (text) => {
        m.textContent = text ?? '';
        m.hidden = !text;
        titleOverMessage();
        if (text) panel.setAttribute('aria-describedby', m.id);
        else panel.removeAttribute('aria-describedby');
      });
    },
    buttons: (v: Value<readonly DialogButton[] | null | undefined>) => {
      const row = el('div', 'bl-dialog-actions-row');
      inner.appendChild(row);
      bind(v, (buttons) => {
        row.replaceChildren();
        initial = null;
        for (const action of buttons ?? []) row.appendChild(actionButton(action));
        row.hidden = !buttons || buttons.length === 0;
      });
    },
  });
}

/** Continuous thumb travel with discrete labelled values. The range input owns keyboard and AT. */
export function DetentTrack(
  binding: readonly [Value<number>, (value: number) => unknown],
  labels: Value<readonly string[]>,
  onCommit?: (() => unknown) | null,
): BloomElement {
  const track = el('label', 'bl-detent-track');
  const fill = el('span', 'bl-detent-fill');
  const dots = el('span', 'bl-detent-dots');
  const thumb = el('span', 'bl-detent-thumb');
  const input = doc().createElement('input');
  input.type = 'range';
  input.min = '0';
  input.step = '1';
  for (const part of [fill, dots, thumb]) part.setAttribute('aria-hidden', 'true');
  track.append(fill, dots, thumb, input);
  let choices: readonly string[] = [];
  let current = 0;
  let drag:
    | {
        id: number;
        left: number;
        width: number;
        rtl: boolean;
        originX: number;
        originY: number;
        moved: boolean;
      }
    | undefined;
  const paint = (fraction: number) => {
    track.style.setProperty('--bl-detent-progress', String(fraction));
    for (let i = 0; i < dots.children.length; i++) {
      dots.children
        .item(i)
        ?.classList.toggle('bl-detent-passed', i <= fraction * (choices.length - 1));
    }
  };
  const update = () => {
    const last = Math.max(0, choices.length - 1);
    const index = Math.min(last, Math.max(0, Math.round(current)));
    input.max = String(last);
    input.disabled = choices.length < 2;
    input.value = String(index);
    input.setAttribute('aria-valuetext', choices[index] ?? '');
    if (!drag) paint(last ? index / last : 0);
  };
  bind(labels, (next) => {
    choices = next;
    track.toggleAttribute('data-empty', !next.length);
    dots.replaceChildren(...next.map(() => doc().createElement('i')));
    update();
  });
  bind(binding[0], (next) => {
    current = next;
    update();
  });
  const select = (value: number) => {
    const next = Math.max(0, Math.min(choices.length - 1, value));
    if (input.disabled || next === current || !Number.isFinite(next)) return;
    current = next;
    binding[1](next);
    update();
  };
  input.addEventListener('input', () => select(input.valueAsNumber));
  const moveTo = (x: number) => {
    if (!drag) return;
    const inset = Math.min(36, drag.width / 2);
    const span = drag.width - 2 * inset;
    if (span <= 0) return;
    const position = Math.min(1, Math.max(0, (x - drag.left - inset) / span));
    const fraction = drag.rtl ? 1 - position : position;
    const index = Math.round(fraction * (choices.length - 1));
    paint(fraction);
    select(index);
  };
  input.addEventListener('pointerdown', (event) => {
    if (drag || input.disabled || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const r = track.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      left: r.left,
      width: r.width,
      rtl: getComputedStyle(track).direction === 'rtl',
      originX: event.clientX,
      originY: event.clientY,
      moved: false,
    };
    input.setPointerCapture(event.pointerId);
    // A touch on a composer accessory leaves the editor and its keyboard in place.
    if (!doc().activeElement?.matches('textarea,input:not([type=range]),[contenteditable=true]'))
      input.focus({ preventScroll: true });
  });
  input.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id || !drag) return;
    const dx = Math.abs(event.clientX - drag.originX),
      dy = Math.abs(event.clientY - drag.originY);
    if (!drag.moved && (dx < 3 || dy > dx)) return;
    drag.moved = true;
    moveTo(event.clientX);
  });
  input.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId || !drag) return;
    const accepted = drag.moved || Math.abs(event.clientY - drag.originY) < 8;
    if (accepted) moveTo(event.clientX);
    drag = undefined;
    update();
    if (accepted) onCommit?.();
  });
  input.addEventListener('lostpointercapture', () => {
    drag = undefined;
    update();
  });
  input.addEventListener('keydown', (event) => {
    if (input.disabled) return;
    if (event.key === 'Enter' && onCommit) {
      event.preventDefault();
      if (!event.repeat) onCommit();
      return;
    }
    // The native range in WebKit treats horizontal arrows as LTR even in an RTL tree.
    // Apply the same visual direction as the thumb and the other two Bloom runtimes.
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const rtl = getComputedStyle(track).direction === 'rtl';
      select(current + ((event.key === 'ArrowLeft') === rtl ? 1 : -1));
    }
  });
  return own(track, {
    label: (value: Value<string>) => bind(value, (text) => input.setAttribute('aria-label', text)),
  });
}
