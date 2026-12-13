// The app's screensaver on the web (`docs/screensaver.mdx`): the in-app host the page's entry starts when bloom.json declares
// `app.screensaver`, `.keepAwake()`, the hold a playing `Video` takes, and `.burnInDrift()`.
//
// - **Idle:** no key, pointer, touch or wheel for the app's `idle` seconds while the page is in front (`visibilitychange`), and no
//   keep-awake hold. The listeners are the window's, in the capture phase, before any view's.
// - **Showing:** the app's `Screensaver` view, mounted in a layer of its own over the whole page (the host's overlay, the one fixed layer
//   Bloom draws), with `\.screensaver` set to `{ host: 'app' }`. The app's tree stays as it is: its focus, its scroll, its route, its state.
// - **Waking:** the first key, pointer, touch or wheel takes it away and is swallowed (a key's down and up, a press's up and click), so the
//   page is exactly where it was and the first key does nothing there. A directional key (up, down, left, right) goes to the screensaver's own screen first
//   (its focus starts inside it): one an `.onMoveCommand` there takes browses it; one nothing takes wakes it as any key.
// - **System:** with `system: true` and the Idle Detection permission already granted, the system's idle shows it too. It never asks.

import { bind, element, mount, type Node } from './core';
import { MOVE_KEYS } from './focus';
import type { BloomElement } from './nodes';
import { type Context, onCleanup, type Value } from './reactive';
import { screensaver as spec } from './tokens.generated';

// ---- keep awake ------------------------------------------------------------------------------

let holds = 0;
let wakeLock: { release(): Promise<void> } | null = null;
let asking = false;

type WakeLockNavigator = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> };
};

/** The screen's wake lock while a hold is held and the page is in front (the browser lets a lock go when the page hides). */
function syncWakeLock(): void {
  const lock = (navigator as WakeLockNavigator).wakeLock;
  if (holds > 0 && !wakeLock && !asking && lock && document.visibilityState === 'visible') {
    asking = true;
    lock.request('screen').then(
      (sentinel) => {
        asking = false;
        if (holds > 0) wakeLock = sentinel;
        else void sentinel.release().catch(() => {});
      },
      () => {
        asking = false;
      },
    );
  } else if (holds === 0 && wakeLock) {
    const held = wakeLock;
    wakeLock = null;
    void held.release().catch(() => {});
  }
}

/** Whether a keep-awake hold is held now: the idle never starts. */
export function keptAwake(): boolean {
  return holds > 0;
}

/**
 * A hold on the screen (`.keepAwake()`, a playing `Video`): while it is on, the in-app idle never starts and the screen stays on (the
 * Screen Wake Lock, where the browser has one). `set(false)` and `release()` let it go; each is idempotent.
 */
export function keepAwakeHold(): { set(on: boolean): void; release(): void } {
  let on = false;
  const set = (next: boolean) => {
    if (next === on) return;
    on = next;
    holds += on ? 1 : -1;
    // Counted from the moment the last hold goes: a video that ends does not hand straight over to the screensaver.
    if (!on && holds === 0) host?.input();
    syncWakeLock();
  };
  return { set, release: () => set(false) };
}

/** `.keepAwake(true)`: while the view is drawn, the screen stays on and the screensaver waits. `false` holds nothing. */
export function m$keepAwake(node: Node, value?: Value<boolean | undefined>): BloomElement {
  const e = element(node);
  const hold = keepAwakeHold();
  bind(value ?? true, (on) => hold.set(on !== false));
  onCleanup(hold.release);
  return e;
}

/**
 * `.burnInDrift()`: the view moves a few points along a slow closed path (`spec.screensaver`: its reach, one loop), so a picture that
 * stays on a screen for hours never marks it. The path is CSS's (`bl-burn-in-drift`), on the compositor.
 */
export function m$burnInDrift(node: Node): BloomElement {
  const e = element(node);
  e.classList.add('bl-burn-in-drift');
  e.style.setProperty('--bl-drift', `${spec.driftAmplitude}px`);
  e.style.setProperty('--bl-drift-period', `${spec.driftPeriod}s`);
  return e;
}

// ---- the person's setting --------------------------------------------------------------------------

const ENABLED_KEY = 'bloom.screensaver.enabled';
let enabled: boolean | null = null;
const enabledListeners = new Set<() => void>();

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Storage blocked (a private window in some browsers): the choice lasts the visit.
    return null;
  }
}

/** Whether the app's own screensaver may show (`ScreensaverSettings.shared.isEnabled`): the person's choice, on where they made none. */
export function screensaverEnabled(): boolean {
  if (enabled === null) {
    try {
      enabled = store()?.getItem(ENABLED_KEY) !== 'false';
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

/** The in-app screensaver on or off, kept for the app on this device; off while it shows takes it away. */
export function setScreensaverEnabled(on: boolean): void {
  if (on === screensaverEnabled()) return;
  enabled = on;
  try {
    store()?.setItem(ENABLED_KEY, on ? 'true' : 'false');
  } catch {
    // Not kept: it holds for the visit.
  }
  host?.enabledChanged();
  for (const listener of enabledListeners) listener();
}

/** Calls `listener` each time the setting changes; returns what stops it. */
export function onScreensaverEnabledChange(listener: () => void): () => void {
  enabledListeners.add(listener);
  return () => {
    enabledListeners.delete(listener);
  };
}

// ---- the in-app host ----------------------------------------------------------------------------

/** What the page's entry says of the app's screensaver (`app.screensaver`). */
export interface ScreensaverOptions {
  /** Seconds without input before it shows (bloom.json's `idle`, at least 60). */
  readonly idle: number;
  /** `system: true`: the system's idle (the Idle Detection API, already granted) shows it too. */
  readonly system?: boolean;
  /** A development build: `globalThis.__bloomScreensaver` shows it now (`show()`) or wakes it (`wake()`). */
  readonly dev?: boolean;
}

/** The view a screensaver draws: the app's `Screensaver`, loaded when it first shows. */
export type ScreensaverView = (props: Record<string, never>) => Node;

interface Host {
  /** Input, or a hold let go: the idle counts from now. */
  input(): void;
  /** The person's setting changed: off takes it away, on counts the idle from now. */
  enabledChanged(): void;
}

let host: Host | null = null;

/** The events that are input: any of them wakes a screensaver and counts as activity. */
const INPUT = [
  'keydown',
  'keyup',
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'click',
  'contextmenu',
  'touchstart',
  'touchmove',
  'touchend',
  'wheel',
] as const;

/** The events of a press after its down: swallowed after a press that woke the screensaver, up to its click. */
const PRESS_AFTER = new Set([
  'pointerup',
  'pointercancel',
  'mouseup',
  'click',
  'contextmenu',
  'touchend',
  'touchmove',
]);

/** How long the rest of a waking press is swallowed when no click ends it (a press that moved, a long press). */
const PRESS_SWALLOW_MS = 1000;

/**
 * Starts the app's screensaver host: `load` gives the app's `Screensaver` view (its chunk, loaded when it first shows). Returns what
 * stops it. One host per page; a second start replaces the first.
 */
export function startScreensaver(
  load: () => Promise<ScreensaverView>,
  options: ScreensaverOptions,
): () => void {
  stop?.();
  const idleMs = Math.max(60, options.idle) * 1000;
  let last = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let layer: HTMLElement | null = null;
  let unmount: (() => void) | null = null;
  let focused: Element | null = null;
  // What the waking input leaves to swallow: the keys whose down woke it (their repeats and their up), the rest of the press.
  const keys = new Set<string>();
  // The left and right keys offered to the screensaver's own screen while it shows (an `.onMoveCommand` there browses it).
  const browsing = new Set<string>();
  let pressUntil = 0;

  let stopped = false;
  const schedule = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (stopped || layer || document.visibilityState !== 'visible') return;
    timer = setTimeout(check, Math.max(0, idleMs - (performance.now() - last)));
  };
  const check = () => {
    timer = undefined;
    if (layer || document.visibilityState !== 'visible') return;
    if (holds > 0 || !screensaverEnabled()) last = performance.now();
    if (performance.now() - last >= idleMs) show();
    else schedule();
  };
  const show = () => {
    if (layer) return;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    focused = document.activeElement;
    const shown = document.createElement('div');
    shown.className = 'bl-screensaver';
    shown.setAttribute('data-bloom-screensaver', '');
    shown.tabIndex = -1;
    document.body.appendChild(shown);
    layer = shown;
    const given: Context = { env: new Map([['screensaver', { host: 'app' }]]) };
    load().then(
      (view) => {
        if (layer !== shown) return;
        unmount = mount(view, shown, {}, given);
        // Its focus starts inside it (its `.defaultFocus()` view, else its first focusable one, else the layer), so a directional key
        // reaches an `.onMoveCommand` there; the page's focus comes back as it wakes.
        const start =
          shown.querySelector<HTMLElement>('[data-default-focus]') ??
          shown.querySelector<HTMLElement>(FOCUSABLE) ??
          shown;
        start.focus({ preventScroll: true });
      },
      (error: unknown) => {
        console.error('[Bloom] the screensaver could not load', error);
        wake();
      },
    );
  };
  const wake = () => {
    if (!layer) return;
    browsing.clear();
    unmount?.();
    unmount = null;
    layer.remove();
    layer = null;
    // The focus is where it was, as if nothing had been drawn over the page.
    if (focused instanceof HTMLElement && focused.isConnected && document.activeElement !== focused)
      focused.focus({ preventScroll: true });
    focused = null;
    last = performance.now();
    schedule();
  };
  const swallow = (event: Event) => {
    event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
  };
  const onInput = (event: Event) => {
    const type = event.type;
    // A pointer that did not move (the browser's own move as the layer comes under a still cursor) is no input.
    if (type === 'pointermove' && !moved(event as PointerEvent)) return;
    last = performance.now();
    if (layer) {
      // A directional key goes to its own screen first: `onUnhandled` wakes it when nothing there takes it.
      const key = (event as KeyboardEvent).code || (event as KeyboardEvent).key;
      if (
        type === 'keydown' &&
        ((browsing.has(key) && (event as KeyboardEvent).repeat) ||
          (directional(event as KeyboardEvent) && inside(event)))
      )
        return void browsing.add(key);
      if (type === 'keyup' && browsing.delete(key)) return;
      // Any other input wakes it; the rest of the gesture that woke it is swallowed too.
      if (type === 'keydown')
        keys.add((event as KeyboardEvent).code || (event as KeyboardEvent).key);
      else if (type !== 'keyup' && type !== 'pointermove' && type !== 'wheel')
        pressUntil = last + PRESS_SWALLOW_MS;
      swallow(event);
      wake();
      return;
    }
    if (type === 'keydown' || type === 'keyup') {
      const key = (event as KeyboardEvent).code || (event as KeyboardEvent).key;
      if (!keys.has(key)) return;
      // The waking key's repeats and its up are swallowed; a new press of it is the page's, though its up never came.
      if (type === 'keydown' && !(event as KeyboardEvent).repeat) return void keys.delete(key);
      if (type === 'keyup') keys.delete(key);
      swallow(event);
      return;
    }
    if (type === 'pointerdown' || type === 'mousedown' || type === 'touchstart') {
      // A new press is the page's (a mouse's down after a touch's is the same press, which the time still covers).
      if (type === 'pointerdown' || last > pressUntil) pressUntil = 0;
      else swallow(event);
      return;
    }
    if (PRESS_AFTER.has(type) && last <= pressUntil) {
      if (type === 'click') pressUntil = 0;
      swallow(event);
    }
  };
  const inside = (event: Event) =>
    layer !== null && event.target instanceof Node && layer.contains(event.target);
  // A directional key the screensaver's screen left (no `.onMoveCommand` took it): it wakes it, as any key.
  const onUnhandled = (event: KeyboardEvent) => {
    const key = event.code || event.key;
    if (!layer || !browsing.has(key) || event.defaultPrevented) return;
    browsing.delete(key);
    keys.add(key);
    swallow(event);
    wake();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') last = performance.now();
    schedule();
    syncWakeLock();
  };
  for (const type of INPUT)
    window.addEventListener(type, onInput, { capture: true, passive: false });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('keydown', onUnhandled);
  host = {
    input: () => {
      last = performance.now();
      schedule();
    },
    enabledChanged: () => {
      if (!screensaverEnabled()) wake();
      last = performance.now();
      schedule();
    },
  };
  // The system's idle (another app's input counts there), where the person already allowed the page to read it.
  const controller = new AbortController();
  if (options.system) void systemIdle(idleMs, show, controller.signal);
  const debug = globalThis as { __bloomScreensaver?: { show(): void; wake(): void } };
  if (options.dev) debug.__bloomScreensaver = { show, wake };
  schedule();

  const stopHost = () => {
    for (const type of INPUT) window.removeEventListener(type, onInput, { capture: true });
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('keydown', onUnhandled);
    controller.abort();
    stopped = true;
    wake();
    schedule();
    host = null;
    if (options.dev) delete debug.__bloomScreensaver;
    if (stop === stopHost) stop = null;
  };
  stop = stopHost;
  return stopHost;
}

let stop: (() => void) | null = null;

/** What takes the focus inside the screensaver when it has no `.defaultFocus()` view. */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** An arrow key with no modifier: what the screensaver's own screen may take (`.onMoveCommand`). */
function directional(event: KeyboardEvent): boolean {
  return (
    event.key in MOVE_KEYS && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
  );
}

/** Whether a pointer's move moved it: a mouse's own move has a distance, a touch's or a pen's always moves. */
function moved(event: PointerEvent): boolean {
  return event.pointerType !== 'mouse' || event.movementX !== 0 || event.movementY !== 0;
}

interface IdleDetectorLike extends EventTarget {
  readonly userState: 'active' | 'idle' | null;
  start(options: { threshold: number; signal?: AbortSignal }): Promise<void>;
}

/** The Idle Detection API where its permission is already granted: never asked for here. */
async function systemIdle(idleMs: number, show: () => void, signal: AbortSignal): Promise<void> {
  const Detector = (globalThis as { IdleDetector?: new () => IdleDetectorLike }).IdleDetector;
  if (!Detector || !navigator.permissions) return;
  try {
    const status = await navigator.permissions.query({ name: 'idle-detection' as PermissionName });
    if (status.state !== 'granted' || signal.aborted) return;
    const detector = new Detector();
    detector.addEventListener('change', () => {
      if (
        detector.userState === 'idle' &&
        document.visibilityState === 'visible' &&
        holds === 0 &&
        screensaverEnabled()
      )
        show();
    });
    await detector.start({ threshold: idleMs, signal });
  } catch {
    // No permission, or a browser that has the name and not the feature: the page's own idle stays.
  }
}
