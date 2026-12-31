// The overlay stack on the DOM (ADR 0004): what a modal surface (a dialog) needs from the page,
// as Bloom's web overlay does it (`overlay/modal-keyboard.ts`, `OverlayInertBoundary`,
// `react-remove-scroll-bar`), without React.
//
// - **Stacking.** Each open surface takes a rank in Bloom's overlay registry (`overlay/stack.ts`,
//   shared on `globalThis`), so it paints above every surface opened before it, a React one
//   included, and under every one opened after. In a React app its root goes into Bloom's portal
//   root (`#bloom-portal-root`), the stacking context React's overlays paint in. The top modal
//   alone takes Escape and keeps Tab.
// - **Inert.** While a modal is open, everything else in the document body is `inert` (out of the
//   tab order and the accessibility tree) and `aria-hidden`; each element gets back exactly what
//   it had when the last modal closes.
// - **Scroll.** The page under a modal does not scroll: the overflow of the document's root is
//   hidden (the root is what scrolls a page on the document's flow), and the body's only when it
//   has an overflow of its own (a body that is no scroller, hidden, clips the page to its box and
//   the offset falls to 0), with the scrollbar's width kept as padding so nothing shifts. The page's scroll offset is never written: it is where it was
//   when the modal closes (scroll restoration has nothing to undo). The modal's own scroller keeps
//   the gesture (`overscroll-behavior: contain`, `dialog.css`), and the backdrop takes none.
// - **Escape**, in modal-keyboard.ts's three steps: claimed in the capture phase by the top
//   modal, dismissed in the bubble phase unless something prevented it, and, for a key a text
//   field stopped, after dispatch. A key that is part of an IME composition is never Escape.
// - **Focus.** On open, the first control inside the panel that is in view (else the panel); Tab
//   wraps inside it; on close, back to what had focus before, once it is no longer inert.

import { browserChromeChanged } from './browser-chrome';
import { available, replacementFor, tabbable } from './focus-target';

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]';
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';

/** An open modal: its root (above everything) and its panel (what holds focus). */
export interface Layer {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  /** Focus destination after dismissal, including a change of presenter. */
  opener?: Element | null;
  /** Child surfaces close before this layer releases focus and input. */
  readonly children: Set<(dismissed: boolean) => void>;
  /** Asks the modal to close (its binding's write): Escape. */
  readonly dismiss: () => void;
}

const stack: Layer[] = [];

/**
 * Bloom's overlay registry (`src/overlay/stack.ts`): one counter for every surface on the page,
 * anchored on `globalThis` so each copy of the code that opens one (Bloom's React overlays and
 * this runtime) shares it. A rank only moves up while anything is open; it resets once the last
 * one closes.
 */
interface Registry {
  sequence: number;
  live: Set<number>;
  listeners?: Set<() => void>;
}
const REGISTRY = '__oxy_so_bloom_overlay_stack__';
/** `OVERLAY_STACK_BASE`, `OVERLAY_STACK_BAND` and `OVERLAY_STACK_MAX_RANK`. */
const STACK_BASE = 1000;
const STACK_BAND = 10;
const STACK_MAX_RANK = 500;

function registry(): Registry {
  const global = globalThis as unknown as Record<string, Registry | undefined>;
  global[REGISTRY] ??= { sequence: 0, live: new Set() };
  return global[REGISTRY];
}

/** A surface's rank, taken as it opens: above every surface open now. Give it back with `releaseRank`. */
export function acquireRank(): number {
  const reg = registry();
  reg.sequence += 1;
  reg.live.add(reg.sequence);
  for (const notify of reg.listeners ?? []) notify();
  return reg.sequence;
}

export function releaseRank(rank: number): void {
  const reg = registry();
  reg.live.delete(rank);
  if (reg.live.size === 0) reg.sequence = 0;
  for (const notify of reg.listeners ?? []) notify();
}

/** The z-index of a rank's root (`layerForRank(rank).root`). */
export function rankZ(rank: number): number {
  return STACK_BASE + STACK_BAND * Math.min(Math.max(rank, 1), STACK_MAX_RANK);
}

/**
 * Where an open surface's root goes: Bloom's portal root in a React app, so it stacks with React's
 * overlays by rank (the portal root takes no pointer input of its own: the root takes it back),
 * else the body. While an element is full screen the browser draws only it and what it holds: a surface opened then
 * (a video's speed menu) goes in it.
 */
export function mountSurface(root: HTMLElement, source?: HTMLElement, modal?: HTMLElement): void {
  const portal = document.getElementById('bloom-portal-root');
  const full = document.fullscreenElement;
  const themed = modal || full ? null : themedHost(source);
  root.style.pointerEvents = portal && !modal && !full && !themed ? 'auto' : '';
  const container = modal ?? full ?? themed ?? portal ?? document.body;
  // Reversing a dismissal reuses the same layer. Reparenting it would interrupt the browser's animation.
  if (root.parentNode !== container) container.appendChild(root);
  releaseTheme.get(root)?.();
  // An opener can acquire a more local scope after its stack moves into a
  // new shell. Natural inheritance still wins while that scope contains both.
  if (source) followSourceTheme(source, root);
}

/** Keep a leaving surface's theme until its last frame, including a reversed dismissal. */
export function unmountSurface(root: HTMLElement): void {
  root.remove();
  releaseTheme.get(root)?.();
}

const releaseTheme = new WeakMap<HTMLElement, () => void>();

// A panel with isolation, transforms or clipping cannot host its own overlays. A
// portal outside it needs the same two independent inheritance chains as its
// source. Only bridge the missing scopes, never the surface's own overrides.
export function followSourceTheme(source: HTMLElement, root: HTMLElement): () => void {
  const inheritScope = !root.hasAttribute('data-bloom-scope');
  const inheritScheme = !root.hasAttribute('data-bloom-scheme') && !root.style.colorScheme;
  const sync = () => {
    const recipe = source.closest<HTMLElement>('[data-bloom-scope]');
    const scheme = source.closest<HTMLElement>('[data-bloom-scheme]');
    if (inheritScope) {
      if (recipe && !recipe.contains(root)) root.dataset.bloomScope = recipe.dataset.bloomScope;
      else delete root.dataset.bloomScope;
    }
    if (inheritScheme) {
      const mode = scheme && !scheme.contains(root) ? scheme.dataset.bloomScheme : undefined;
      root.style.colorScheme = mode ?? '';
      if (mode) root.dataset.bloomScheme = mode;
      else delete root.dataset.bloomScheme;
    }
  };
  const observer = new MutationObserver(sync);
  for (
    let node: HTMLElement | null = source;
    node && node !== document.body;
    node = node.parentElement
  )
    observer.observe(node, {
      attributes: true,
      attributeFilter: ['data-bloom-scope', 'data-bloom-scheme'],
    });
  sync();
  const release = () => {
    observer.disconnect();
    if (inheritScope) delete root.dataset.bloomScope;
    if (inheritScheme) {
      root.style.colorScheme = '';
      delete root.dataset.bloomScheme;
    }
    releaseTheme.delete(root);
  };
  releaseTheme.set(root, release);
  return release;
}

/**
 * Where a surface opened from `source` lives so it inherits its theme: the nearest view around `source` with a colour or a scheme of its own
 * (`data-bloom-scope`, `data-bloom-scheme`: `theme.ts`), when that is not the page. The theme cascades from that view to everything inside it, the
 * surface too, and follows it live; nothing is copied onto the surface. None (the end of the body) when the page itself carries the theme, or when the
 * view would not let a fixed, topmost surface be one: something from it up is a containing block for fixed boxes (a transform, a filter, a
 * containment) or a stacking context the page's other layers could cover.
 */
function themedHost(source: HTMLElement | undefined): HTMLElement | null {
  const host = source?.closest<HTMLElement>('[data-bloom-scope],[data-bloom-scheme]');
  if (!host || host === document.documentElement || host === document.body) return null;
  for (let n: HTMLElement | null = host; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    const contains = /paint|layout|strict|content/.test(s.contain ?? '');
    const changes = /transform|filter|perspective/.test(s.willChange ?? '');
    const backdrop = (s as CSSStyleDeclaration & { backdropFilter?: string }).backdropFilter;
    const layered =
      (s.position !== 'static' && s.zIndex !== 'auto' && s.zIndex !== '') ||
      (s.opacity !== '' && Number(s.opacity) < 1) ||
      s.isolation === 'isolate';
    if (
      (s.transform && s.transform !== 'none') ||
      (s.filter && s.filter !== 'none') ||
      (backdrop && backdrop !== 'none') ||
      (s.perspective && s.perspective !== 'none') ||
      contains ||
      changes ||
      layered
    )
      return null;
  }
  return host;
}

/** A portalled control keeps the palette of its source, including live theme changes. */
export function followPortalPalette(
  anchor: HTMLElement,
  ...layers: HTMLElement[]
): (() => void) | undefined {
  const scope = anchor.closest<HTMLElement>('[data-bloom-dom-palette]');
  const sync = () => {
    const palette = scope?.dataset.bloomDomPalette;
    for (const layer of layers) {
      if (palette) layer.dataset.bloomDomPalette = palette;
      else delete layer.dataset.bloomDomPalette;
    }
  };
  sync();
  if (!scope) return;
  const changes = new MutationObserver(sync);
  changes.observe(scope, { attributes: true, attributeFilter: ['data-bloom-dom-palette'] });
  return () => changes.disconnect();
}

const ranks = new WeakMap<Layer, number>();

/**
 * The top modal of this stack, when it is the top surface on the page: a React overlay opened
 * after it (a menu a TS component opened) holds the keys while it is open, as Bloom's own
 * surfaces stand aside for the one above them (`isTopmostOverlayLayer`).
 */
export function topLayer(): Layer | undefined {
  const top = stack[stack.length - 1];
  if (!top) return undefined;
  const rank = ranks.get(top);
  for (const live of registry().live) if (rank !== undefined && live > rank) return undefined;
  return top;
}

/** Every element `inert` was set on, and what it had before. */
const hidden = new Map<Element, { inert: boolean; ariaHidden: string | null }>();
let scrollLock: { root: string; overflow: string; paddingRight: string } | null = null;

/** The elements inside the node Tab can land on, in document order. */
export function tabbablesWithin(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(tabbable);
}

/** Stop at the first candidate wholly inside the panel. Focusing must never scroll the page. */
function firstInView(
  panel: HTMLElement,
  selector: string,
  accepts: (item: HTMLElement) => boolean,
) {
  const box = panel.getBoundingClientRect();
  for (const element of panel.querySelectorAll<HTMLElement>(selector)) {
    if (!accepts(element)) continue;
    const r = element.getBoundingClientRect();
    if (r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right)
      return element;
  }
}

export function initialFocusWithin(panel: HTMLElement): HTMLElement {
  return firstInView(panel, FOCUSABLE, tabbable) ?? panel;
}

// Whether the last input was a key (not a pointer), as the browser's own `:focus-visible` decides: a modal opened from a key shows where focus
// went (a ring on its first control); one opened by a pointer, or with no input at all (an address such as `/settings` opening it on load),
// focuses its panel, which draws no ring, and the first Tab goes to the first control (`onTab`). A shortcut with a modifier is not typing.
let keyed = false;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey) keyed = true;
    },
    true,
  );
  document.addEventListener(
    'pointerdown',
    () => {
      keyed = false;
    },
    true,
  );
}

/**
 * The focus a modal takes as it opens: what it asks for (`requested`), else its first control when a key opened it, else the panel itself, so a
 * modal opened without a keyboard draws no focus ring (focus-visible semantics, the same for every dialog). Never scrolls.
 */
export function focusOnOpen(panel: HTMLElement, requested?: HTMLElement | null): void {
  // A requested action can still be loading or disabled. Leave the next
  // action for a deliberate Tab instead of silently choosing on its behalf.
  const target =
    requested && requested !== panel && !available(requested)
      ? panel
      : (requested ?? (keyed ? initialFocusWithin(panel) : panel));
  // `focusVisible` (FocusOptions) tells the browser the same where it knows the option.
  target.focus({ preventScroll: true, focusVisible: keyed } as FocusOptions);
}

/** Replacing a focused step can leave focus on the page, or in a departing child layer.
 * Announce the new heading without putting a newly mounted confirmation under Enter. */
export function focusAfterStep(layer: Layer, departing?: HTMLElement): void {
  const { panel } = layer;
  const doc = panel.ownerDocument;
  if (doc.activeElement !== doc.body && !departing?.contains(doc.activeElement)) return;
  if (!panel.isConnected || topLayer() !== layer) return;
  const heading = firstInView(
    panel,
    HEADING,
    (item) => item.tabIndex < 0 && !!item.textContent?.trim() && available(item),
  );
  if (heading && !heading.hasAttribute('tabindex')) {
    heading.tabIndex = -1;
    heading.addEventListener(
      'blur',
      () => {
        if (heading.tabIndex === -1) heading.removeAttribute('tabindex');
      },
      { once: true },
    );
  }
  focusOnOpen(panel, heading ?? panel);
}

/** Focus is somewhere typing goes: Escape that a field stopped still dismisses. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest('[contenteditable="true"],[contenteditable=""]'))
    return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target.tagName !== 'INPUT') return false;
  return ![
    'button',
    'checkbox',
    'radio',
    'range',
    'submit',
    'reset',
    'file',
    'color',
    'image',
  ].includes((target as HTMLInputElement).type);
}

/**
 * Everything in the body but the open layers: inert and hidden from assistive technology. An
 * element holding a layer (Bloom's portal root) stays as it is; what else it holds is hidden.
 */
function hideOthers(): void {
  const roots: Element[] = stack.map((l) => l.root);
  const within = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      // The toast region (`toast.ts`) is above every surface and stays live: a toast over a modal can still be read and closed.
      if (roots.includes(child) || hidden.has(child) || child.hasAttribute('data-bl-toast-region'))
        continue;
      if (roots.some((root) => child.contains(root))) {
        within(child);
        continue;
      }
      hidden.set(child, {
        inert: (child as HTMLElement).inert === true || child.hasAttribute('inert'),
        ariaHidden: child.getAttribute('aria-hidden'),
      });
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
    }
  };
  within(document.body);
  // A layer under the top one is behind it: inert too, until the top one closes.
  for (const [i, layer] of stack.entries()) {
    const under = i < stack.length - 1;
    layer.root.toggleAttribute('inert', under);
    if (under) layer.root.setAttribute('aria-hidden', 'true');
    else layer.root.removeAttribute('aria-hidden');
  }
}

function restoreOthers(): void {
  for (const [element, was] of hidden) {
    if (!was.inert) element.removeAttribute('inert');
    if (was.ariaHidden === null) element.removeAttribute('aria-hidden');
    else element.setAttribute('aria-hidden', was.ariaHidden);
  }
  hidden.clear();
}

function lockScroll(): void {
  if (scrollLock) return;
  const body = document.body;
  const gap = window.innerWidth - document.documentElement.clientWidth;
  const root = document.documentElement;
  // The body is hidden too only when it has an overflow of its own (it scrolls itself, or would once the root is hidden). A body with
  // none is not a scroller: hiding it clips the page to the body's box, and when the body has a height of its own (`height: 100%`) the
  // document's scroll range shrinks to the window and the page jumps to its top (a picture opening the viewer took the feed up).
  const bodyStyle = getComputedStyle(body);
  const bodyScrolls = /auto|scroll|overlay|hidden/.test(
    `${bodyStyle.overflowY} ${bodyStyle.overflow}`,
  );
  scrollLock = {
    root: root.style.overflow,
    overflow: body.style.overflow,
    paddingRight: body.style.paddingRight,
  };
  root.style.overflow = 'hidden';
  if (bodyScrolls) body.style.overflow = 'hidden';
  if (gap > 0) body.style.paddingRight = `${gap}px`;
}

function unlockScroll(): void {
  if (!scrollLock) return;
  document.documentElement.style.overflow = scrollLock.root;
  document.body.style.overflow = scrollLock.overflow;
  document.body.style.paddingRight = scrollLock.paddingRight;
  scrollLock = null;
}

let pending: { event: KeyboardEvent; layer: Layer } | null = null;

function onCapture(event: KeyboardEvent): void {
  // `isComposing` (and keyCode 229, which Safari still sends): the key is the IME's.
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
  const top = topLayer();
  if (event.defaultPrevented || !top) return;
  pending = { event, layer: top };
  setTimeout(() => {
    if (pending?.event !== event) return;
    pending = null;
    if (!event.defaultPrevented && isTextEntry(event.target) && topLayer() === top) top.dismiss();
  }, 0);
}

function onBubble(event: KeyboardEvent): void {
  if (pending?.event !== event) return;
  const { layer } = pending;
  pending = null;
  // A handler inside the child may already have closed it or opened another
  // surface. The same keystroke must never dismiss that other layer.
  if (event.defaultPrevented || topLayer() !== layer) return;
  event.preventDefault();
  layer.dismiss();
}

function onTab(event: KeyboardEvent): void {
  const top = topLayer();
  // A surface above the modal (a select's list) took the key.
  if (event.key !== 'Tab' || !top || event.defaultPrevented) return;
  const items = tabbablesWithin(top.panel);
  if (items.length === 0) {
    event.preventDefault();
    top.panel.focus({ preventScroll: true });
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  // A step heading is a reading position, not an extra stop in the Tab sequence.
  const enter =
    active === top.panel ||
    !top.panel.contains(active) ||
    (active instanceof HTMLElement && active.tabIndex < 0 && active.matches(HEADING));
  if (enter || (event.shiftKey ? active === first : active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/** Opens `layer` above every other: its z-index, the page inert and still, the keys its own. */
export function openLayer(layer: Layer): void {
  stack.push(layer);
  const rank = acquireRank();
  ranks.set(layer, rank);
  layer.root.style.zIndex = String(rankZ(rank));
  if (stack.length === 1) {
    lockScroll();
    window.addEventListener('keydown', onCapture, true);
    window.addEventListener('keydown', onBubble);
    window.addEventListener('keydown', onTab);
  }
  hideOthers();
  // The backdrop dims the browser's chrome too.
  browserChromeChanged();
}

/** Closes `layer`: the one under it (or the page) gets the inertness, the scroll and the keys back. */
export function closeLayer(layer: Layer, dismissed = true): void {
  const at = stack.indexOf(layer);
  if (at === -1) return;
  for (const close of [...layer.children].reverse()) close(dismissed);
  stack.splice(at, 1);
  // An adaptive replacement can open while its predecessor still owns focus.
  // Keep the original trigger when that predecessor disappears out of order.
  for (const next of stack) {
    if (next.opener && layer.root.contains(next.opener)) next.opener = layer.opener ?? null;
  }
  const rank = ranks.get(layer);
  if (rank !== undefined) releaseRank(rank);
  ranks.delete(layer);
  layer.root.removeAttribute('inert');
  browserChromeChanged();
  if (stack.length > 0) {
    hideOthers();
    return;
  }
  restoreOthers();
  unlockScroll();
  pending = null;
  window.removeEventListener('keydown', onCapture, true);
  window.removeEventListener('keydown', onBubble);
  window.removeEventListener('keydown', onTab);
}

/** Ownership follows the anchor rather than whichever modal happened to open last. */
export function containingLayer(anchor: HTMLElement): Layer | undefined {
  for (let index = stack.length - 1; index >= 0; index--) {
    const layer = stack[index];
    if (layer?.root.contains(anchor)) return layer;
  }
  return undefined;
}

/** The open layers, bottom first (for tests). */
export function openLayers(): readonly Layer[] {
  return stack;
}

/** Return focus if it still belongs to the departing surface, including
 * a sibling dismiss button that received focus on pointer down. */
export function restoreFocus(target: Element | null, departing: HTMLElement): void {
  if (!(target instanceof HTMLElement)) return;
  const active = document.activeElement;
  if (active && active !== document.body && !departing.contains(active)) return;
  const opener = target.isConnected ? target : replacementFor(target);
  if (opener && !opener.closest('[inert]')) opener.focus({ preventScroll: true });
  const parent = topLayer();
  if (parent && parent.panel !== departing) focusAfterStep(parent, departing);
}
