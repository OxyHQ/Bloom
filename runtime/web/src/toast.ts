// `toast(…)` on the DOM (ADR 0004): the same call and the same semantics as Kotlin's (`ui/Toast.kt`): `toast("Saved")`,
// `toast("Couldn't save", type: "error", description: "Try again later")`, the typed members `toast.success`, `.error`, `.warning`,
// `.info` and `.loading`, an `id` that replaces the toast on screen, `duration` in ms (3000 by default, none for a `loading`
// toast), `dismissible: false`, `action:` with `onAction:` (a button on the toast), `secondaryAction:` with `onSecondaryAction:` (a
// second, quieter one before it: a question's "Not now") and `persistent: true` (no timer: it stays until one of its buttons, its
// dismissal or `toast.dismiss` takes it away). A toast is an event, not a view: it is
// drawn into one region at the end of the body that the first call makes, so a page that never calls `toast` has neither this
// file, its rules (`/*needs:bl-toast*/`) nor a node in the document.
//
// - **Stack.** The newest toast is in front at the bottom; up to two more peek out behind it, each 8px higher and a little
//   narrower, at the front one's height with their content hidden (all in one grid cell, so no script measures a height). Older
//   toasts wait, hidden and with no timer, until the ones in front go (Kotlin draws only the last three).
// - **Time.** Each visible toast runs its own timer; hovering or focusing the stack stops them and leaving starts the rest of the
//   time again.
// - **Dismiss.** The close button, Escape while focus is in the stack, a swipe to the left past a third of the toast, the action,
//   `toast.dismiss(id)` (one) and `toast.dismiss()` (all).
// - **Assistive technology.** The region is a labelled live region (`aria-live="polite"`); an `error` toast is `role="alert"`,
//   the others `role="status"`. A toast behind the front one is hidden from it.
// - **Motion.** The toast rises from 50px below over 300ms and goes back over 200ms, in CSS; with reduced motion there is none
//   and it is removed at once.
// - **Place.** The nearest host draws the stack (`.toastHost()`, `m$toastHost`): of the hosts in front (a screen covered by a push or
//   a tab out of sight is not, nor one under a modal), the one drawn last (a thread over the app's root, a sheet over its screen).
//   The host places it in its own flow, as the old kit's single outlet lifted by what claimed the bottom edge: in the host's bottom
//   toolbar, a box of no height before its controls that the stack hangs up from (so it rides the bar, the keyboard and the tabs
//   with it, and the content keeps its room), else at the host's foot, sticky over the chrome's room. The region is one element,
//   moved to the host that draws: a toast is never drawn twice. With no host, the app's root: fixed at the bottom, above the safe
//   area and the composer or the tab bar on the page (the stylesheet's anchor), above every surface (a modal's too: the region is
//   exempt from the overlay's inertness), as before.

import {
  GlyphMetaWarning,
  GlyphCheckCircleFill,
  GlyphMetaFbCross,
  GlyphMetaErrorFill,
  GlyphInfoFill,
} from './glyphs';
import { element } from './core';
import { m$iconOnly, m$shape, m$size, m$style, m$tint } from './modifiers';
import { Button, Icon, type BloomElement } from './nodes';
import { context, effect, isGetter, onCleanup, untrack, type Value } from './reactive';
import { spinnerGlyph } from './spinner';
import { nameWithWord } from './bloom-words';

/** What a toast is asked for besides its title: Kotlin's `BloomToast`, and an action. */
export interface ToastOptions {
  /** `"success"`, `"error"`, `"warning"`, `"info"` or `"loading"`; any other (or none) is a plain toast. */
  readonly type?: string | null;
  readonly description?: string | null;
  /** How long it stays, in ms: 3000 by default, none for `loading`. */
  readonly duration?: number | null;
  /** A toast with the id of one on screen replaces it. */
  readonly id?: string | number | null;
  /** `false`: no close button, swipe or Escape takes it away (its duration and `toast.dismiss` still do). */
  readonly dismissible?: boolean | null;
  /** A button on the toast: its label, and what it does (the toast goes after). */
  readonly action?: string | null;
  readonly onAction?: (() => unknown) | null;
  /**
   * A second button, before the first and quieter (a question's "Not now" beside its "Look for them"): its label, and what it does (the
   * toast goes after). With it the two are a row of their own, the first one filled in the accent: after the title, or under the
   * description when there is one.
   */
  readonly secondaryAction?: string | null;
  readonly onSecondaryAction?: (() => unknown) | null;
  /** `true`: no timer; the toast stays until one of its buttons, its dismissal or `toast.dismiss` takes it away (`duration` is not read). */
  readonly persistent?: boolean | null;
}

/** The members' options: the type is the member's. */
type MemberOptions = Omit<ToastOptions, 'type'>;

/** `toastDefaults.duration`. */
const DEFAULT_MS = 3000;
/** How many toasts are drawn (`visibleToasts`); a toast behind the front one is 8px higher and a little narrower. */
const VISIBLE = 3;

const GLYPHS: Readonly<Record<string, string>> = {
  success: GlyphCheckCircleFill,
  error: GlyphMetaErrorFill,
  warning: GlyphMetaWarning,
  info: GlyphInfoFill,
};

interface Entry {
  readonly key: string | number;
  readonly card: HTMLElement;
  title: string;
  options: ToastOptions;
  /** ms of its time left, `null` for no time. */
  remaining: number | null;
  /** When the running timer was started. */
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const entries: Entry[] = [];
let region: HTMLElement | undefined;
let counter = 0;
/** Whether the pointer or the keyboard is in the stack, which stops every timer. */
let held = false;

function now(): number {
  return Date.now();
}

/** A view that hosts the toasts (`.toastHost()`): its element, when it was drawn, and whether its screen is in front. */
interface Host {
  readonly element: HTMLElement;
  /** Its box of no height the stack hangs up from, made the first time it draws. */
  slot: HTMLElement | undefined;
  inFront: boolean;
}

/** The hosts drawn, the first drawn first: the last one in front draws the stack. */
const hosts: Host[] = [];

/**
 * `.toastHost()`: the view hosts the toasts raised while it is in front (a thread above its composer, a sheet inside itself). It is in
 * front while the stack it is in says its screen is (`screenActive`, as `.onScreenFocus` reads it), and it stops hosting when it goes.
 *
 * ```swift
 * thread.bottomToolbar(composer, { placement: "overlay", keyboard: "follow" }).toastHost()
 * ```
 */
export function m$toastHost(node: Node): BloomElement {
  const e = element(node);
  e.setAttribute('data-bl-toast-host', '');
  const host: Host = { element: e, slot: undefined, inFront: true };
  hosts.push(host);
  const given = context()?.env?.get('screenActive') as Value<boolean | undefined> | undefined;
  if (isGetter(given))
    effect(() => {
      host.inFront = given() !== false;
      untrack(replace);
    });
  else {
    host.inFront = given !== false;
    // Drawn with toasts already up: they move to it once it is in the document.
    replace();
  }
  onCleanup(() => {
    const at = hosts.indexOf(host);
    if (at !== -1) hosts.splice(at, 1);
    host.slot?.remove();
    replace();
  });
  return e;
}

/** Whether `e` can be reached: in the document, not hidden and not behind a modal (`inert`). Read from attributes, never the layout. */
function reachable(e: HTMLElement): boolean {
  return e.isConnected && !e.closest('[inert], [hidden]');
}

/**
 * The host's own bottom toolbar, the screen's bar it was declared on (`.bottomToolbar(…).toastHost()`) or the one around it
 * (`.toastHost().bottomToolbar(…)`): drawn, and holding a view.
 */
function barOf(e: HTMLElement): HTMLElement | null {
  const screen = e.matches('.bl-bottom-toolbar-screen')
    ? e
    : e.parentElement?.matches('.bl-bottom-toolbar-viewport')
      ? e.parentElement.parentElement
      : null;
  const bar = screen?.querySelector<HTMLElement>(':scope > .bl-screen-bottom-toolbar') ?? null;
  if (!bar || screen?.hasAttribute('data-bottom-toolbar-aside') || !reachable(bar)) return null;
  return [...bar.children].some((child) => !child.classList.contains('bl-toast-slot')) ? bar : null;
}

/** Where the stack is drawn now: the slot of the last host in front that can be reached, else the end of the body (the app's root). */
function place(): void {
  if (!region) return;
  let host: Host | undefined;
  for (let i = hosts.length - 1; i >= 0; i--) {
    const candidate = hosts[i]!;
    if (candidate.inFront && reachable(candidate.element)) {
      host = candidate;
      break;
    }
  }
  if (!host) {
    if (region.parentElement !== document.body) document.body.appendChild(region);
    return;
  }
  host.slot ??= document.createElement('div');
  const slot = host.slot;
  slot.className = 'bl-toast-slot';
  const bar = barOf(host.element);
  if (bar) {
    delete slot.dataset.at;
    if (bar.firstElementChild !== slot) bar.prepend(slot);
  } else {
    slot.dataset.at = 'end';
    if (slot.parentElement !== host.element || host.element.lastElementChild !== slot)
      host.element.appendChild(slot);
  }
  if (region.parentElement !== slot) slot.appendChild(region);
}

/** A host came, went, or came in front: the stack goes where it is drawn now, once the document has it. */
function replace(): void {
  if (!region || entries.length === 0) return;
  queueMicrotask(place);
}

/** The region the toasts are drawn in, made by the first toast: empty and live before anything is put in it, then put in its place. */
function ensureRegion(): HTMLElement {
  if (region) {
    place();
    return region;
  }
  const e = document.createElement('section');
  e.className = 'bl-toast-region';
  e.setAttribute('data-bl-toast-region', '');
  nameWithWord(e, 'notifications');
  e.setAttribute('aria-live', 'polite');
  e.setAttribute('aria-relevant', 'additions text');
  e.tabIndex = -1;
  e.addEventListener('pointerenter', () => hold(true));
  e.addEventListener('pointerleave', () => hold(e.contains(document.activeElement)));
  e.addEventListener('focusin', () => hold(true));
  e.addEventListener('focusout', (event) => {
    if (!e.contains(event.relatedTarget as Node | null)) hold(false);
  });
  e.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const front = entries[entries.length - 1];
    if (front && front.options.dismissible !== false) {
      event.preventDefault();
      dismiss(front.key);
    }
  });
  region = e;
  place();
  return e;
}

/** The stack's timers stop while the pointer or the keyboard is in it, and start again with what was left. */
function hold(on: boolean): void {
  if (held === on) return;
  held = on;
  for (const entry of entries) (on ? stop : start)(entry);
}

function start(entry: Entry): void {
  if (entry.timer !== undefined || entry.remaining === null || held || entry.card.hidden) return;
  entry.startedAt = now();
  entry.timer = setTimeout(() => dismiss(entry.key), entry.remaining);
}

function stop(entry: Entry): void {
  if (entry.timer === undefined) return;
  clearTimeout(entry.timer);
  entry.timer = undefined;
  if (entry.remaining !== null)
    entry.remaining = Math.max(0, entry.remaining - (now() - entry.startedAt));
}

/** A glyph of Bloom's set at the toast's size. */
function glyph(path: string, size: number): HTMLElement {
  const icon = Icon(path);
  icon.$own?.size?.(size as never);
  return icon;
}

function text(tag: 'p', cls: string, value: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = value;
  return e;
}

/** The toast's content: its status disc, its text and its buttons. Built again when an `id` replaces the toast. */
function fill(entry: Entry): void {
  const { card, options } = entry;
  const type = options.type ?? '';
  card.dataset.type = type;
  card.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const parts: HTMLElement[] = [];
  const mark = type === 'loading' ? 'loading' : GLYPHS[type];
  if (mark !== undefined) {
    const disc = document.createElement('span');
    disc.className = 'bl-toast-disc';
    disc.setAttribute('aria-hidden', 'true');
    if (type === 'loading') {
      // Bloom's spinner, 20 across in the disc's colour (`spinner.ts`).
      const spinner = spinnerGlyph(20);
      spinner.classList.add('bl-toast-spinner');
      disc.appendChild(spinner);
    } else disc.appendChild(glyph(mark, 20));
    parts.push(disc);
  }
  const body = document.createElement('div');
  body.className = 'bl-toast-body';
  body.appendChild(text('p', 'bl-toast-title', entry.title));
  if (options.description) body.appendChild(text('p', 'bl-toast-description', options.description));
  parts.push(body);
  if (options.secondaryAction) {
    // Two answers (the old kit's `action` and `cancel`): the quieter one first, then the first, filled in the accent; Bloom's Button,
    // compact. A row of their own after the title, or under the description when there is one.
    const actions = document.createElement('div');
    actions.className = 'bl-toast-actions';
    actions.appendChild(
      answer(entry, options.secondaryAction, options.onSecondaryAction, 'subtle', 'neutral'),
    );
    if (options.action)
      actions.appendChild(answer(entry, options.action, options.onAction, 'solid', 'accent'));
    if (options.description) body.appendChild(actions);
    else parts.push(actions);
  } else if (options.action) {
    // Bloom's Button (ADR 0015): plain, compact, in the accent.
    const action = m$size(
      m$style(Button(document.createTextNode(options.action)), 'plain'),
      'compact',
    );
    action.classList.add('bl-toast-action');
    action.addEventListener('click', () => {
      // The toast goes with its action, as a sonner action does; the action runs first.
      try {
        void options.onAction?.();
      } finally {
        dismiss(entry.key);
      }
    });
    parts.push(action);
  }
  if (options.dismissible !== false) {
    const close = m$iconOnly(
      m$shape(m$size(m$style(Button(glyph(GlyphMetaFbCross, 16)), 'plain'), 'compact'), 'circle'),
    );
    close.classList.add('bl-toast-close');
    nameWithWord(close, 'close');
    close.addEventListener('click', () => dismiss(entry.key));
    parts.push(close);
  }
  card.replaceChildren(...parts);
}

/** One of a toast's two answers: Bloom's Button, compact, in `style` and `tint`; it runs `run` and the toast goes. */
function answer(
  entry: Entry,
  label: string,
  run: (() => unknown) | null | undefined,
  style: 'solid' | 'subtle',
  tint: 'accent' | 'neutral',
): HTMLElement {
  const button = m$tint(
    m$size(m$style(Button(document.createTextNode(label)), style), 'compact'),
    tint,
  );
  button.classList.add('bl-toast-answer');
  button.addEventListener('click', () => {
    try {
      void run?.();
    } finally {
      dismiss(entry.key);
    }
  });
  return button;
}

/** A swipe to the left past a third of the toast takes it away (`swipeToDismissDirection`); a shorter one lets it go back. */
function swipe(entry: Entry): void {
  const { card } = entry;
  let from: number | undefined;
  let by = 0;
  card.addEventListener('pointerdown', (event) => {
    if (entry.options.dismissible === false || event.pointerType === 'mouse') return;
    if ((event.target as HTMLElement).closest('button')) return;
    from = event.clientX;
    by = 0;
    card.setPointerCapture?.(event.pointerId);
  });
  card.addEventListener('pointermove', (event) => {
    if (from === undefined) return;
    by = Math.min(0, event.clientX - from);
    card.style.setProperty('--bl-toast-drag', `${by}px`);
    card.dataset.dragging = '';
  });
  const end = () => {
    if (from === undefined) return;
    from = undefined;
    delete card.dataset.dragging;
    // The card's own width: read once, at the end of the gesture, never while it moves.
    if (by < -card.offsetWidth / 3) dismiss(entry.key);
    else card.style.removeProperty('--bl-toast-drag');
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

/** Puts the stack in order: the last three are drawn, the newest in front; the others wait with no timer. */
function sync(): void {
  const shown = entries.slice(-VISIBLE);
  for (const entry of entries) {
    const at = shown.indexOf(entry);
    if (at === -1) {
      entry.card.hidden = true;
      delete entry.card.dataset.behind;
      stop(entry);
      continue;
    }
    const behind = shown.length - 1 - at;
    entry.card.hidden = false;
    entry.card.dataset.behind = String(behind);
    // A toast behind the front one is a sliver of the stack: its content is not read out.
    entry.card.toggleAttribute('inert', behind > 0);
    entry.card.setAttribute('aria-hidden', behind > 0 ? 'true' : 'false');
    start(entry);
  }
}

function open(message: string, options: ToastOptions): string | number {
  // No page to show it on (`bloom test`, a server's render): a toast is told and drawn nowhere, never an error in the code that told it.
  if (typeof document === 'undefined') return options.id ?? ++counter;
  const where = ensureRegion();
  const duration = options.persistent
    ? null
    : (options.duration ?? (options.type === 'loading' ? null : DEFAULT_MS));
  const existing = options.id == null ? undefined : entries.find((e) => e.key === options.id);
  if (existing) {
    // Replaced in place: the same card, the same place in the stack, its time started again.
    stop(existing);
    existing.options = options;
    existing.remaining = duration;
    existing.title = message;
    fill(existing);
    sync();
    return existing.key;
  }
  const key = options.id ?? ++counter;
  const card = document.createElement('div');
  card.className = 'bl-toast';
  const entry: Entry = {
    key,
    card,
    title: message,
    options,
    remaining: duration,
    startedAt: 0,
    timer: undefined,
  };
  fill(entry);
  swipe(entry);
  entries.push(entry);
  where.appendChild(card);
  sync();
  return key;
}

/** Takes the toast `id` (or every toast) off the stack: it goes back over 200ms, and is removed when that ends. */
function dismiss(id?: string | number | null): void {
  const leaving = id == null ? entries.splice(0) : entries.filter((entry) => entry.key === id);
  for (const entry of leaving) {
    const at = entries.indexOf(entry);
    if (at !== -1) entries.splice(at, 1);
    stop(entry);
    retire(entry);
  }
  sync();
}

/** A toast that is going: out of the stack at once (nothing reads it, nothing presses it), gone when its animation ends. */
function retire({ card }: Entry): void {
  const focused = card.contains(document.activeElement);
  card.dataset.leaving = '';
  card.setAttribute('inert', '');
  card.setAttribute('aria-hidden', 'true');
  // Focus stays in the stack, not on the page's body.
  if (focused) region?.focus({ preventScroll: true });
  // The animation is CSS's: with reduced motion there is none, and there is nothing to wait for.
  const animations = card.getAnimations?.() ?? [];
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() =>
    card.remove(),
  );
}

/** The type of what `$toast` is: the callable and its members, as Kotlin's `toast` object. */
export interface Toaster {
  (message: string, options?: ToastOptions): string | number;
  success(message: string, options?: MemberOptions): string | number;
  error(message: string, options?: MemberOptions): string | number;
  warning(message: string, options?: MemberOptions): string | number;
  info(message: string, options?: MemberOptions): string | number;
  loading(message: string, options?: MemberOptions): string | number;
  dismiss(id?: string | number | null): void;
}

/**
 * `toast(…)`: what a `.bloom` file's `toast("Saved")` calls on the DOM. The first call makes the region the toasts are drawn in.
 *
 * ```swift
 * Button("Save") { toast("Saved") }
 * Button("Remove") { toast.error("Could not remove", description: "Try again", action: "Retry", onAction: { remove() }) }
 * ```
 *
 * Written as literals and one call marked pure, so a page that never calls `toast` drops all of this file from its bundle.
 */
export const $toast: Toaster = /* @__PURE__ */ Object.assign(
  (message: string, options?: ToastOptions): string | number => open(message, options ?? {}),
  {
    success: (message: string, options?: MemberOptions) =>
      open(message, { ...options, type: 'success' }),
    error: (message: string, options?: MemberOptions) =>
      open(message, { ...options, type: 'error' }),
    warning: (message: string, options?: MemberOptions) =>
      open(message, { ...options, type: 'warning' }),
    info: (message: string, options?: MemberOptions) => open(message, { ...options, type: 'info' }),
    loading: (message: string, options?: MemberOptions) =>
      open(message, { ...options, type: 'loading' }),
    dismiss,
  },
);

/** Leaves nothing of what was shown (a test's: the module's stack is the page's). */
export function resetToasts(): void {
  for (const entry of entries.splice(0)) {
    stop(entry);
    entry.card.remove();
  }
  region?.remove();
  region = undefined;
  for (const host of hosts.splice(0)) host.slot?.remove();
  held = false;
  counter = 0;
}
