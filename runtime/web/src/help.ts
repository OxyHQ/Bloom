// `.help("Share this post")` on the DOM (SwiftUI's `.help`): what the view does, said in a tooltip and to a screen reader. The bubble
// shows over the page after the pointer rests on the view for 500 ms, at once when the keyboard's focus reaches it, and goes when the
// pointer leaves, the focus moves, Escape is pressed or the view is pressed. A touch shows none (a phone's hold is the view's own
// `.onLongPress`). The words are the view's description (`aria-describedby`), never its name: an icon-only button keeps its `.label`.
//
// The bubble is one element per view, kept in the document while the view is drawn (a description must be there to be read), shown
// in the top layer (`popover="manual"`) so nothing has to raise it, and placed under the view, centred on it, above it where it does not
// fit below, 8 px inside the window.

import { bind, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

/** How long the pointer rests on a view before its help shows (the platform's own tooltip delay). */
export const HELP_DELAY = 500;
/** The gap between the view and its bubble, and the bubble's least room from the window's edges. */
const GAP = 6;
const EDGE = 8;

let helpIds = 0;

function element(node: Node): BloomElement {
  if (node instanceof HTMLElement || node instanceof SVGElement) return node as BloomElement;
  const e: BloomElement = el('div', 'bl-v');
  insert(e, node);
  return e;
}

/** Places `tip` under `anchor`, centred on it, above it where it does not fit below, inside the window. */
function place(tip: HTMLElement, anchor: Element): void {
  const view = anchor.getBoundingClientRect();
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const doc = anchor.ownerDocument;
  const W = doc.documentElement.clientWidth || doc.defaultView?.innerWidth || 0;
  const H = doc.documentElement.clientHeight || doc.defaultView?.innerHeight || 0;
  const below = view.bottom + GAP;
  const top =
    below + height > H - EDGE && view.top - GAP - height >= EDGE ? view.top - GAP - height : below;
  const left = Math.min(
    Math.max(EDGE, view.left + view.width / 2 - width / 2),
    Math.max(EDGE, W - EDGE - width),
  );
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

/** `.help("…")`: the view's tooltip and description. `none` or an empty text: neither. */
export function m$help(node: Node, text: Value<string | undefined | null>): BloomElement {
  const e = element(node);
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
    font: '500 12px/16px var(--bl-font, Inter, system-ui, sans-serif)',
    pointerEvents: 'none',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
  } satisfies Partial<CSSStyleDeclaration>);
  doc.body.appendChild(tip);
  let words = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown = false;
  const hide = () => {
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
  };
  const show = () => {
    clearTimeout(timer);
    timer = undefined;
    if (shown || !words || !e.isConnected) return;
    shown = true;
    tip.hidden = false;
    try {
      tip.showPopover?.();
    } catch {
      // Already open, or no top layer: the fixed bubble still shows.
    }
    place(tip, e);
  };
  bind(text, (value) => {
    words = typeof value === 'string' ? value.trim() : '';
    tip.textContent = words;
    const ids = (e.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((id) => id && id !== tip.id);
    if (words) ids.push(tip.id);
    if (ids.length) e.setAttribute('aria-describedby', ids.join(' '));
    else e.removeAttribute('aria-describedby');
    if (!words) hide();
    else if (shown) place(tip, e);
  });
  e.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch' || !words) return;
    clearTimeout(timer);
    timer = setTimeout(show, HELP_DELAY);
  });
  e.addEventListener('pointerleave', hide);
  e.addEventListener('pointerdown', hide);
  e.addEventListener('focusin', (event) => {
    const target = event.target as Element | null;
    // The keyboard's focus, not a press's.
    if (target?.matches?.(':focus-visible')) show();
  });
  e.addEventListener('focusout', hide);
  e.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && shown) {
      event.stopPropagation();
      hide();
    }
  });
  onCleanup(() => {
    hide();
    tip.remove();
  });
  return e;
}
