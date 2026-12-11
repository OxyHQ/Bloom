// `.help("Share this post")` on the DOM (SwiftUI's `.help`) and `Tooltip(trigger, content)` (the kit's `Tooltip`): what a view does, said in
// a bubble and to a screen reader. One bubble draws both. It shows over the page after the pointer rests on the view (500 ms for `.help`,
// the platform's tooltip delay; a desktop's 1 s for a `Tooltip`, or its `.openDelay`), at once when the keyboard's focus reaches it, and
// goes when the pointer leaves, the focus moves, Escape is pressed or the view is pressed. A touch shows none (a phone's hold is the view's
// own `.onLongPress`). The words are the view's description (`aria-describedby`), never its name: an icon-only button keeps its `.label`.
// A `Tooltip`'s `.presented($open)` shows it while the binding is true and writes what showing and hiding it do.
//
// The bubble is one element per view, kept in the document while the view is drawn (a description must be there to be read), shown
// in the top layer (`popover="manual"`) so nothing has to raise it, and placed under the view (or above it, a `Tooltip`'s `.side(.top)`),
// centred on it, on the other side where it does not fit, 8 px inside the window. A `Tooltip` sets its words in the kit's sizes: `sm`
// 12 on 16 medium, 6 by 10 in, an 8 corner; `md` 14 on 20 medium, 8 by 12 in, a 10 corner.

import { bind, type Child, el, element, insert, type Node } from './core';
import { own, type BloomElement } from './nodes';
import { $v, onCleanup, untrack, type Value } from './reactive';
import { milliseconds } from './hover-card';

/** How long the pointer rests on a view before its help shows (the platform's own tooltip delay). */
export const HELP_DELAY = 500;
/** How long it rests on a `Tooltip`'s trigger before it shows: a desktop's own wait for a help tag. */
export const TOOLTIP_DELAY = 1000;
/** A `Tooltip`'s sizes (the kit's): its padding, its corner and its type. */
const TOOLTIP_SIZES: Readonly<Record<'sm' | 'md', Partial<CSSStyleDeclaration>>> = {
  sm: {
    padding: '6px 10px',
    borderRadius: '8px',
    font: '500 12px/16px var(--bloom-font-sans)',
    letterSpacing: '0.15px',
  },
  md: {
    padding: '8px 12px',
    borderRadius: '10px',
    font: '500 14px/20px var(--bloom-font-sans)',
    letterSpacing: '0',
  },
};
/** The gap between the view and its bubble, and the bubble's least room from the window's edges. */
const GAP = 6;
const EDGE = 8;

let helpIds = 0;

/** Places `tip` on `side` of `anchor`, centred on it, on the other side where it does not fit, inside the window. */
function place(tip: HTMLElement, anchor: Element, side: 'top' | 'bottom'): void {
  const view = anchor.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const doc = anchor.ownerDocument;
  const W = doc.documentElement.clientWidth || doc.defaultView?.innerWidth || 0;
  const H = doc.documentElement.clientHeight || doc.defaultView?.innerHeight || 0;
  const below = view.bottom + GAP;
  const above = view.top - GAP - height;
  const fitsBelow = below + height <= H - EDGE;
  const fitsAbove = above >= EDGE;
  const top =
    side === 'top'
      ? fitsAbove || !fitsBelow
        ? above
        : below
      : fitsBelow || !fitsAbove
        ? below
        : above;
  const left = Math.min(
    Math.max(EDGE, view.left + view.width / 2 - width / 2),
    Math.max(EDGE, W - EDGE - width),
  );
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

/** What a bubble's owner sets after it is drawn. */
interface Bubble {
  /** Its words, or a view of its own (a `Tooltip`'s content), and whether it has any. */
  setContent(content: string | globalThis.Node | null | undefined): void;
  delay: number;
  side: 'top' | 'bottom';
  /** A `Tooltip`'s `.presented`: told when it shows or hides, and shown or hidden by it. */
  onChange?: (shown: boolean) => void;
  show(): void;
  hide(): void;
  /** Whether it shows now. */
  shown(): boolean;
  readonly tip: HTMLElement;
}

/** The bubble that describes `e` (`anchor`, the box it is placed against and that the pointer rests on, `e` by default). */
function bubble(e: HTMLElement, anchor: HTMLElement = e): Bubble {
  const doc = e.ownerDocument;
  const tip = doc.createElement('div');
  tip.id = `bl-help-${++helpIds}`;
  tip.className = 'bl-help';
  tip.setAttribute('role', 'tooltip');
  tip.setAttribute('popover', 'manual');
  tip.hidden = true;
  Object.assign(tip.style, {
    position: 'fixed',
    inset: 'auto',
    margin: '0',
    boxSizing: 'border-box',
    maxWidth: '240px',
    padding: '4px 8px',
    border: '0',
    borderRadius: '8px',
    background: 'var(--foreground, #111)',
    color: 'var(--background, #fff)',
    font: '500 12px/16px var(--bloom-font-sans)',
    pointerEvents: 'none',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
  } satisfies Partial<CSSStyleDeclaration>);
  doc.body.appendChild(tip);
  let has = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown = false;
  const b: Bubble = {
    tip,
    delay: HELP_DELAY,
    side: 'bottom',
    shown: () => shown,
    setContent(content) {
      tip.replaceChildren();
      if (typeof content === 'string') {
        const words = content.trim();
        tip.textContent = words;
        has = words !== '';
      } else if (content != null) {
        tip.appendChild(content);
        has = true;
      } else has = false;
      const ids = (e.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .filter((id) => id && id !== tip.id);
      if (has) ids.push(tip.id);
      if (ids.length) e.setAttribute('aria-describedby', ids.join(' '));
      else e.removeAttribute('aria-describedby');
      if (!has) b.hide();
      else if (shown) place(tip, anchor, b.side);
    },
    hide() {
      clearTimeout(timer);
      timer = undefined;
      if (!shown) return;
      shown = false;
      try {
        tip.hidePopover?.();
      } catch {
        // Not open in the top layer (a browser without popovers).
      }
      tip.hidden = true;
      b.onChange?.(false);
    },
    show() {
      clearTimeout(timer);
      timer = undefined;
      if (shown || !has || !anchor.isConnected) return;
      shown = true;
      tip.hidden = false;
      try {
        tip.showPopover?.();
      } catch {
        // Already open, or no top layer: the fixed bubble still shows.
      }
      place(tip, anchor, b.side);
      b.onChange?.(true);
    },
  };
  anchor.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch' || !has) return;
    clearTimeout(timer);
    timer = setTimeout(b.show, b.delay);
  });
  anchor.addEventListener('pointerleave', b.hide);
  anchor.addEventListener('pointerdown', b.hide);
  anchor.addEventListener('focusin', (event) => {
    const target = event.target as Element | null;
    // The keyboard's focus, not a press's.
    if (target?.matches?.(':focus-visible')) b.show();
  });
  anchor.addEventListener('focusout', b.hide);
  anchor.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && shown) {
      event.stopPropagation();
      b.hide();
    }
  });
  onCleanup(() => {
    b.hide();
    tip.remove();
  });
  return b;
}

/** `.help("…")`: the view's tooltip and description. `none` or an empty text: neither. */
export function m$help(node: Node, text: Value<string | undefined | null>): BloomElement {
  const e = element(node);
  const b = bubble(e);
  bind(text, (value) => b.setContent(typeof value === 'string' ? value : ''));
  return e;
}

/**
 * `Tooltip(trigger, content)`: `trigger` with a bubble of `content` (a text, also its description, or a view of its own, named with
 * `.label`). `.presented($open)` binds whether it shows and what showing and hiding write; `.side(.top)` puts it above the trigger (below
 * by default); `.openDelay` is how long the pointer rests before it shows (a duration token, 1 s by default); `.size(.sm | .md)` its type.
 * The trigger keeps its own box: the tooltip draws nothing around it.
 */
export function Tooltip(trigger: Child, content: Value<unknown>): BloomElement {
  const e: BloomElement = el('span', 'bl-tooltip');
  insert(e, trigger);
  const anchor = (e.firstElementChild as HTMLElement | null) ?? e;
  const b = bubble(e, anchor);
  b.delay = TOOLTIP_DELAY;
  Object.assign(b.tip.style, TOOLTIP_SIZES.sm);
  bind(content, (value) => {
    if (value instanceof globalThis.Node) {
      const view = el('div', 'bl-tooltip-view');
      insert(view, value as Child);
      b.setContent(view);
    } else b.setContent(value == null ? '' : String(value));
  });
  return own(
    e,
    {
      presented: (binding: readonly [Value<boolean>, (open: boolean) => unknown]) => {
        let writing = false;
        b.onChange = (shown) => {
          if (!writing && untrack(() => !!$v(binding[0])) !== shown) binding[1](shown);
        };
        bind(binding[0], (open) => {
          // Its own write coming back changes nothing (a hide would drop the pointer's pending show).
          if (!!open === b.shown()) return;
          writing = true;
          if (open) b.show();
          else b.hide();
          writing = false;
        });
      },
      side: (v: Value<string>) =>
        bind(v, (side) => {
          b.side = side === 'top' ? 'top' : 'bottom';
        }),
      openDelay: (v: Value<string | number>) =>
        bind(v, (delay) => {
          b.delay = milliseconds(delay, TOOLTIP_DELAY);
        }),
      size: (v: Value<string>) =>
        bind(v, (size) => {
          Object.assign(b.tip.style, TOOLTIP_SIZES[size === 'md' ? 'md' : 'sm']);
        }),
    },
    'tooltip',
  );
}
