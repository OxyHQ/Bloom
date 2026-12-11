// `HoverCard(trigger) { card }` on the DOM (ADR 0004): Bloom's web `HoverCard` (`hover-card/HoverCard.web.tsx`,
// `HoverCardPanel.tsx`) without React. A card that opens while the pointer rests on its trigger, or keyboard focus lands on it, and
// stays up while the pointer travels onto it.
//
// ```swift
// HoverCard(Avatar(user.avatar)) {
//   UserHoverCard(user.name, { username: user.handle, bio: user.bio })
// }
// .openDelay(.fast)
// .side(.top)
// ```
//
// - **Intent** (`use-hover-intent.ts`, `constants.ts`). The pointer has to rest on the trigger for `openDelay` (400 ms) before the
//   card opens, so it does not flash across every name the pointer crosses on its way somewhere else; it stays `closeDelay` (150 ms)
//   after the pointer leaves the trigger or the card, long enough to cross the gap between them. One timer: a pending open and a
//   pending close can never both fire, and `presented` is only written when the value would change. A press on the trigger closes
//   the card and cancels the open that was pending: the press goes where it goes.
// - **Keyboard.** Focus that `:focus-visible` (a keyboard's, not a click's) lands on the trigger opens it after the same delay;
//   leaving the trigger closes it; Escape closes it (and nothing under it); Tab goes on to the next control, the card is a
//   preview, not a step of the page's order.
// - **Touch.** A touch pointer opens nothing: a tap is a press, which the element under the finger (a link, an avatar) owns, and a
//   device with no hovering pointer (`any-hover: none`) never opens one. Kotlin and Swift draw the trigger alone, with no card,
//   as the original app does (`ProfileHoverCard/index.tsx`).
// - **One at a time.** Opening a card closes every other at once. A press outside, a scroll anywhere but inside the card, a resize,
//   a route change, and the view going away close it too; nothing is laid over the page, so the page keeps its scroll, its clicks
//   and its focus (`floating.ts`'s `hover` presentation: the same surface, stacking and portal root the menus use).
// - **Placement.** Once, as it opens (`placeCard`): below the trigger and centred on it, flipped above when it does not fit,
//   clamped 8px inside the viewport, 8px away from the trigger (`.side`, `.align`). The card is out of
//   flow, so nothing moves under the page when it opens. A card above its trigger hangs from its bottom edge: when its data
//   arrives and it grows, it grows away from the trigger.
// - **Lazy.** The card's view is built when the card opens, in a root of its own that is disposed after its exit, so a feed of a
//   hundred posts builds none. The compiler gives the card as a function (`() => [card]`) for that; a card passed as a view is
//   built with the page and shown when it opens.
// - **Semantics.** The card is a non-modal `dialog` named by `.label` ("Hover card"), the trigger's control says it has one
//   (`aria-haspopup="dialog"`, `aria-expanded`) and, while it is open, is described by it (`aria-describedby`).
// - **One card for one id.** Triggers with the same `.id` (every avatar, name and @handle of one person) are one card: the pointer
//   going from one to another while it is open, or within its close delay, takes the card with it. The same card slides to the new
//   trigger (`floating.ts`'s `reanchor`, 180 ms, its transform alone), with its content and its state as they were: nothing is built
//   or read again, nothing fades. A trigger of another id waits for its own open delay, as any card does.
// - **Motion.** The surface's own fade, scale and 2px blur from the side it opens on, 150 ms, nothing under reduced motion.
// - **Controlled.** `.presented($open)` binds whether it is open, and what showing and hiding writes: a card whose content closes
//   it (the profile it previews was opened) writes `$open = false`.

import { glass } from './glass';
import { type Child, bind, el, insert } from './core';
import { type Floating, type HoverPlacement, openFloating } from './floating';
import { $pathname } from './navigator';
import { type BloomElement, own } from './nodes';
import {
  catcherAround,
  context,
  effect,
  isGetter,
  onCleanup,
  root,
  untrack,
  type Value,
} from './reactive';

/** `HOVER_CARD_OPEN_DELAY` and `HOVER_CARD_CLOSE_DELAY`. */
const OPEN_DELAY = 400;
const CLOSE_DELAY = 150;
/** `HOVER_CARD_SIDE_OFFSET`: the gap between the trigger and the card. */
const SIDE_OFFSET = 8;
/** `HOVER_CARD_INSET`: the card's inset, the one `UserHoverCard` draws on its own. */
export const HOVER_CARD_INSET = 15;
/** The card's content lives on through its exit (`floating.ts`'s 150 ms), then is disposed. */
const DISPOSE_AFTER = 300;

/** The spec's `duration` scale (`scales.duration`): the names an app writes for a wait, in milliseconds. */
export const DURATIONS: Readonly<Record<string, number>> = {
  instant: 100,
  fast: 150,
  normal: 200,
  slow: 300,
};

/** A wait as an app writes it: a duration token (`.fast`, `'400'`) or milliseconds. */
export function milliseconds(value: number | string | null | undefined, fallback: number): number {
  if (typeof value === 'number') return Math.max(0, value);
  if (typeof value === 'string') {
    const named = DURATIONS[value];
    if (named !== undefined) return named;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.max(0, parsed);
  }
  return fallback;
}

/** What a card is built from: a view, or the function that builds it when the card opens. */
type Content = Child | (() => readonly Child[]);

let serial = 0;
/** What the open card offers the other triggers: its id, and taking it to one of them. */
interface OpenCard {
  readonly close: () => void;
  /** Closes it after its close delay (the pointer left the trigger it is at). */
  readonly hide: () => void;
  /** The `.id` of its triggers, if they have one. */
  readonly key: () => string | undefined;
  /** The trigger it is placed against. */
  readonly at: () => HTMLElement;
  /** Places it against `wrapper`, another trigger of the same id, and keeps it open. */
  readonly adopt: (wrapper: HTMLElement) => void;
}
/** The card that is open, if any: opening another closes it. */
let current: OpenCard | null = null;
/** The open cards, for tests. */
export function openHoverCards(): number {
  return current ? 1 : 0;
}

/** A mouse and a pen hover; a touch "hover" is the first half of a tap. */
const hovers = (event: Event): boolean => (event as PointerEvent).pointerType !== 'touch';

/** A device that cannot hover (a phone, a tablet without a mouse) never opens a card. */
function canHover(): boolean {
  return globalThis.matchMedia?.('(any-hover: hover)').matches ?? true;
}

/** Keyboard focus only: a mouse click focuses what it lands on too, and opening on that would reopen a card the click meant to get past. */
function focusVisible(event: Event): boolean {
  const target = event.target as { matches?: (selector: string) => boolean } | null;
  try {
    return target?.matches?.(':focus-visible') ?? false;
  } catch {
    // An engine without `:focus-visible` throws on the selector.
    return false;
  }
}

/** The control the trigger's attributes go on: the focusable child (a link, a button), else the wrapper itself. */
function controlOf(wrapper: HTMLElement): HTMLElement {
  const first = wrapper.firstElementChild as HTMLElement | null;
  return first && (first.tabIndex >= 0 || first.matches('a[href], button')) ? first : wrapper;
}

/**
 * `HoverCard(trigger) { card }`: `trigger` is what the pointer rests on, and `card` what it presents. `.presented($open)` binds
 * whether it is open; `.openDelay`, `.closeDelay`, `.side`, `.align`, `.padded`, `.label`, `.disabled`.
 */
export function HoverCard(trigger: Child, content: Content): BloomElement {
  const wrapper: BloomElement = el('div', 'bl-hover-card');
  insert(wrapper, trigger);
  // What the card is built under later, as the content of `ErrorBoundary` is: the environment around the card, and the boundary.
  const given = context();
  const outer = catcherAround();
  const id = `bl-hover-card-${++serial}`;

  let openDelay = OPEN_DELAY;
  let closeDelay = CLOSE_DELAY;
  let side: HoverPlacement['side'] = 'bottom';
  let align: HoverPlacement['align'] = 'center';
  let padded = true;
  let label = 'Hover card';
  let testID: string | undefined;
  let disabled = false;
  let binding: readonly [Value<boolean>, (open: boolean) => unknown] | null = null;

  /** The card is up (its panel is in the document, or is leaving). */
  let open = false;
  let floating: Floating | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let described: HTMLElement | null = null;
  let panelEl: HTMLElement | null = null;
  /** Disposes what the open card's view built, once its exit is over. */
  let disposeLater: (() => void) | undefined;
  /** The trigger the open card is placed against: this one, or another of the same id that took it. */
  let at: HTMLElement = wrapper;

  const hold = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  /** Shows or hides the card, through the binding when there is one. */
  const setOpen = (next: boolean): void => {
    if (binding) void binding[1](next);
    else if (next) present();
    else retract();
  };

  /** One timer: whatever was scheduled is replaced, and `setOpen` is only called when the value would change. */
  const schedule = (next: boolean, delay: number): void => {
    hold();
    const apply = () => {
      timer = undefined;
      if (open !== next) setOpen(next);
    };
    if (delay <= 0) apply();
    else timer = setTimeout(apply, delay);
  };
  const show = () => schedule(true, openDelay);
  const hide = () => schedule(false, closeDelay);
  /** Closes at once, whatever is pending (Escape, a press, another card opening). */
  const dismiss = (): void => {
    hold();
    if (open) setOpen(false);
  };

  /** The `.id` the triggers of one card share (`m$id`'s `data-bl-id`). */
  const key = (): string | undefined => wrapper.dataset.blId || undefined;

  /** Takes the open card to `other`: the same panel, slid there, its timer held, the trigger's attributes moved. */
  const adopt = (other: HTMLElement): void => {
    hold();
    if (!open || other === at) return;
    const control = controlOf(other);
    floating?.reanchor(other, control);
    at = other;
    if (described) {
      described.removeAttribute('aria-describedby');
      if (described.hasAttribute('aria-expanded')) described.setAttribute('aria-expanded', 'false');
    }
    described = control;
    control.setAttribute('aria-describedby', id);
    if (control.hasAttribute('aria-expanded')) control.setAttribute('aria-expanded', 'true');
  };

  const self: OpenCard = { close: dismiss, hide, key, at: () => at, adopt };

  /** The open card of this trigger's id, when there is one: this trigger takes it instead of opening its own. */
  const shared = (): OpenCard | null => {
    const k = key();
    return k !== undefined && current?.key() === k && current.at().isConnected ? current : null;
  };
  /** Rests on this trigger: an open card of its id comes here; else its own opens after its delay. */
  const enter = (): void => {
    const card = shared();
    if (card) card.adopt(wrapper);
    else show();
  };
  /** Leaves this trigger: the card placed against it closes after its delay. */
  const leave = (): void => {
    if (current && current !== self && current.at() === wrapper) current.hide();
    else hide();
  };

  function present(): void {
    if (open || disabled || !wrapper.isConnected) return;
    // One card at a time: the one that was open closes now, not after its own delay.
    if (current && current !== self) current.close();
    const panel = el('div', 'bl-floating bl-hover-card-panel bl-surface');
    panel.id = id;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', label);
    if (testID !== undefined) panel.setAttribute('data-testid', testID);
    panel.classList.toggle('bl-hover-card-bare', !padded);
    glass(panel, padded, 'overlay');
    // The card's view is built now, in a root of its own: the page that holds a hundred triggers builds none.
    let stop: (() => void) | undefined;
    try {
      root(
        (dispose) => {
          stop = dispose;
          insert(
            panel,
            typeof content === 'function' && !isGetter(content as Value<unknown>)
              ? (content as () => readonly Child[])()
              : (content as Child),
          );
        },
        true,
        given,
        outer ?? undefined,
      );
    } catch (error) {
      stop?.();
      if (globalThis.console) console.error('Bloom DOM: a hover card failed to build', error);
      return;
    }
    const control = controlOf(wrapper);
    panel.addEventListener('pointerenter', (event) => {
      if (hovers(event)) hold();
    });
    panel.addEventListener('pointerleave', (event) => {
      if (hovers(event)) hide();
    });
    at = wrapper;
    floating = openFloating({
      anchor: wrapper,
      trigger: control,
      panel,
      minWidth: 0,
      hover: { side, align, offset: SIDE_OFFSET, alignOffset: 0 },
      dismiss,
      closeWithOwner: () => {
        hold();
        if (open) setOpen(false);
      },
    });
    open = true;
    current = self;
    described = control;
    control.setAttribute('aria-describedby', id);
    if (control !== wrapper || control.tabIndex >= 0) control.setAttribute('aria-expanded', 'true');
    disposeLater = stop;
    panelEl = panel;
  }

  function retract(): void {
    if (!open) return;
    open = false;
    floating?.close();
    floating = null;
    if (current === self) current = null;
    described?.removeAttribute('aria-describedby');
    if (described?.hasAttribute('aria-expanded')) described.setAttribute('aria-expanded', 'false');
    described = null;
    panelEl = null;
    const stop = disposeLater;
    disposeLater = undefined;
    if (stop) setTimeout(stop, DISPOSE_AFTER);
  }

  // The trigger's own attributes: it has a card (it is not told it is open until it is).
  const control = controlOf(wrapper);
  if (control !== wrapper || control.tabIndex >= 0) {
    control.setAttribute('aria-haspopup', 'dialog');
    control.setAttribute('aria-expanded', 'false');
  } else wrapper.setAttribute('aria-haspopup', 'dialog');

  wrapper.addEventListener('pointerenter', (event) => {
    if (!disabled && hovers(event) && canHover()) enter();
  });
  wrapper.addEventListener('pointerleave', (event) => {
    if (hovers(event)) leave();
  });
  // A press on the trigger goes where it goes; the card has nothing more to say, and the one that was about to open never does.
  wrapper.addEventListener('pointerdown', dismiss);
  // Focus and blur bubble here from the focusable child, so the wrapper needs no tab stop of its own.
  wrapper.addEventListener('focusin', (event) => {
    if (!disabled && canHover() && focusVisible(event)) enter();
  });
  wrapper.addEventListener('focusout', (event) => {
    const to = (event as FocusEvent).relatedTarget as globalThis.Node | null;
    if (!to || !wrapper.contains(to)) leave();
  });

  // A route change closes it: the page the card was previewing from is not the page in front of the person any more.
  let path: string | undefined;
  const pathname = $pathname();
  effect(() => {
    const next = pathname();
    if (path !== undefined && next !== path) untrack(dismiss);
    path = next;
  });
  const left = () => dismiss();
  globalThis.addEventListener?.('popstate', left);
  globalThis.addEventListener?.('pagehide', left);
  // The view going away closes it at once and disposes what it built (no dismissal: its binding is left as it is).
  onCleanup(() => {
    globalThis.removeEventListener?.('popstate', left);
    globalThis.removeEventListener?.('pagehide', left);
    hold();
    const stop = disposeLater;
    retract();
    stop?.();
  });

  return own(wrapper, {
    presented: (b: readonly [Value<boolean>, (open: boolean) => unknown]) => {
      binding = b;
      bind(b[0], (wanted) => (wanted ? present() : retract()));
    },
    openDelay: (v: Value<number | string>) =>
      bind(v, (ms) => {
        openDelay = milliseconds(ms, OPEN_DELAY);
      }),
    closeDelay: (v: Value<number | string>) =>
      bind(v, (ms) => {
        closeDelay = milliseconds(ms, CLOSE_DELAY);
      }),
    side: (v: Value<string>) =>
      bind(v, (s) => {
        side = s === 'top' ? 'top' : 'bottom';
      }),
    align: (v: Value<string>) =>
      bind(v, (a) => {
        align = a === 'start' || a === 'end' ? a : 'center';
      }),
    padded: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        padded = !!on;
      }),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        label = l ?? 'Hover card';
        panelEl?.setAttribute('aria-label', label);
      }),
    testID: (v: Value<string>) =>
      bind(v, (t) => {
        testID = t;
      }),
    disabled: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        disabled = !!d;
        if (disabled) dismiss();
      }),
  });
}
