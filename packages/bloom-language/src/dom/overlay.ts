// The overlay stack on the DOM (ADR 0004): what a modal surface (a dialog) needs from the page,
// as Bloom's web overlay does it (`overlay/modal-keyboard.ts`, `OverlayInertBoundary`,
// `react-remove-scroll-bar`), without React.
//
// - **Stacking.** Each open modal is a layer, its z-index above the one under it; the top one
//   alone takes Escape and keeps Tab.
// - **Inert.** While a modal is open, everything else in the document body is `inert` (out of the
//   tab order and the accessibility tree) and `aria-hidden`; each element gets back exactly what
//   it had when the last modal closes.
// - **Scroll.** The page under a modal does not scroll: the body's overflow is hidden, with the
//   scrollbar's width kept as padding so nothing shifts. The page's scroll offset is never
//   written: it is where it was when the modal closes (scroll restoration has nothing to undo).
// - **Escape**, in modal-keyboard.ts's three steps: claimed in the capture phase by the top
//   modal, dismissed in the bubble phase unless something prevented it, and, for a key a text
//   field stopped, after dispatch. A key that is part of an IME composition is never Escape.
// - **Focus.** On open, the first control inside the panel that is in view (else the panel); Tab
//   wraps inside it; on close, back to what had focus before, once it is no longer inert.

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]';

/** An open modal: its root (above everything) and its panel (what holds focus). */
export interface Layer {
  readonly root: HTMLElement;
  readonly panel: HTMLElement;
  /** Asks the modal to close (its binding's write): Escape. */
  readonly dismiss: () => void;
}

const stack: Layer[] = [];
/** Above the page and anything it stacks: each layer one more. */
const Z_BASE = 1000;

/** Every element `inert` was set on, and what it had before. */
const hidden = new Map<Element, { inert: boolean; ariaHidden: string | null }>();
let scrollLock: { overflow: string; paddingRight: string } | null = null;

function visible(element: HTMLElement): boolean {
  for (let n: HTMLElement | null = element; n; n = n.parentElement) {
    const style = getComputedStyle(n);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

/** The elements inside `node` Tab can land on, in document order. */
export function tabbablesWithin(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      !element.closest('[hidden], [aria-hidden="true"], [inert]') &&
      visible(element),
  );
}

/** The first control wholly inside the panel's box (initial focus never scrolls), else the panel. */
export function initialFocusWithin(panel: HTMLElement): HTMLElement {
  const box = panel.getBoundingClientRect();
  return (
    tabbablesWithin(panel).find((element) => {
      const r = element.getBoundingClientRect();
      return (
        r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right
      );
    }) ?? panel
  );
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

/** Everything in the body but the open layers: inert and hidden from assistive technology. */
function hideOthers(): void {
  const roots = new Set(stack.map((l) => l.root));
  for (const child of Array.from(document.body.children)) {
    if (roots.has(child as HTMLElement) || hidden.has(child)) continue;
    hidden.set(child, {
      inert: (child as HTMLElement).inert === true || child.hasAttribute('inert'),
      ariaHidden: child.getAttribute('aria-hidden'),
    });
    child.setAttribute('inert', '');
    child.setAttribute('aria-hidden', 'true');
  }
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
  scrollLock = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
  body.style.overflow = 'hidden';
  if (gap > 0) body.style.paddingRight = `${gap}px`;
}

function unlockScroll(): void {
  if (!scrollLock) return;
  document.body.style.overflow = scrollLock.overflow;
  document.body.style.paddingRight = scrollLock.paddingRight;
  scrollLock = null;
}

let pending: KeyboardEvent | null = null;

function onCapture(event: KeyboardEvent): void {
  // `isComposing` (and keyCode 229, which Safari still sends): the key is the IME's.
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
  if (event.defaultPrevented || stack.length === 0) return;
  pending = event;
  const top = stack[stack.length - 1]!;
  setTimeout(() => {
    if (pending !== event) return;
    pending = null;
    if (!event.defaultPrevented && isTextEntry(event.target) && stack[stack.length - 1] === top)
      top.dismiss();
  }, 0);
}

function onBubble(event: KeyboardEvent): void {
  if (pending !== event) return;
  pending = null;
  if (event.defaultPrevented) return;
  event.preventDefault();
  stack[stack.length - 1]?.dismiss();
}

function onTab(event: KeyboardEvent): void {
  const top = stack[stack.length - 1];
  if (event.key !== 'Tab' || !top) return;
  const items = tabbablesWithin(top.panel);
  if (items.length === 0) {
    event.preventDefault();
    top.panel.focus({ preventScroll: true });
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  const outside = active === top.panel || !top.panel.contains(active);
  if (event.shiftKey ? outside || active === first : outside || active === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/** Opens `layer` above every other: its z-index, the page inert and still, the keys its own. */
export function openLayer(layer: Layer): void {
  stack.push(layer);
  layer.root.style.zIndex = String(Z_BASE + stack.length);
  if (stack.length === 1) {
    lockScroll();
    window.addEventListener('keydown', onCapture, true);
    window.addEventListener('keydown', onBubble);
    window.addEventListener('keydown', onTab);
  }
  hideOthers();
}

/** Closes `layer`: the one under it (or the page) gets the inertness, the scroll and the keys back. */
export function closeLayer(layer: Layer): void {
  const at = stack.indexOf(layer);
  if (at === -1) return;
  stack.splice(at, 1);
  layer.root.removeAttribute('inert');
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

/** The open layers, bottom first (for tests). */
export function openLayers(): readonly Layer[] {
  return stack;
}

/** Focus back to `target` once it is not inert, unless something else took focus meanwhile. */
export function restoreFocus(target: Element | null, panel: HTMLElement): void {
  if (!(target instanceof HTMLElement) || !target.isConnected || target.closest('[inert]')) return;
  const active = document.activeElement;
  if (active && active !== document.body && !panel.contains(active)) return;
  target.focus({ preventScroll: true });
}
