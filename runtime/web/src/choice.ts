// A choice a control shows before the app has it (`Tabs`, `Segmented`, the tab bar): a press marks the option chosen at once, and the app is told
// once that mark is on the screen. What the app does with it (a screen built, a list drawn, an address written, a read begun) never holds the mark
// back: the press paints in the frame after it, the app's work in the frames after that. The control shows the app's value again as soon as the app
// writes one (the choice, or another it decided on), or if it has not written one a second after the press.

import { $signal, $v, effect, type Getter, untrack, type Value } from './reactive';

/** How long a press shows its choice without the app writing one before the control shows the app's value again, in ms. */
const UNANSWERED = 1000;
/** When a page that draws no frame (a hidden tab) gives the app the choice anyway, in ms. */
const NO_FRAME = 100;

/**
 * Runs `fn` once the frame after now has been painted: in a task after the next animation frame (the paint comes between them), or after a short
 * wait where no frame comes (a hidden page, a test without frames).
 */
export function afterPaint(fn: () => void): void {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    fn();
  };
  const visible = globalThis.document?.visibilityState !== 'hidden';
  if (typeof requestAnimationFrame === 'function' && visible) {
    requestAnimationFrame(() => setTimeout(go, 0));
    setTimeout(go, NO_FRAME);
  } else setTimeout(go, 0);
}

/** A control's choice: what it shows chosen, and a press. */
export interface Choice<T> {
  /** The option shown chosen: the one pressed last until the app writes its value, the app's value otherwise. */
  readonly shown: Getter<T>;
  /** A press of `next`: shown chosen now, given to the app once that is painted. */
  choose(next: T): void;
}

/** The choice of a control bound to `selection` (`[value, write]`, the binding the app gave it). */
export function choice<T>(selection: readonly [Value<T>, (next: T) => unknown]): Choice<T> {
  const [value, write] = selection;
  const [held, hold] = $signal<{ readonly value: T } | undefined>(undefined);
  let unanswered: ReturnType<typeof setTimeout> | undefined;
  let presses = 0;
  const release = () => {
    clearTimeout(unanswered);
    unanswered = undefined;
    if (untrack(held)) hold(undefined);
  };
  // The app wrote a value (the choice, or another): it is what the control shows from now on.
  let first = true;
  let last: T | undefined;
  effect(() => {
    const now = $v(value);
    const same = !first && Object.is(now, last);
    first = false;
    last = now;
    if (!same) untrack(release);
  });
  const shown = (() => {
    const pressed = held();
    return pressed ? pressed.value : $v(value);
  }) as Getter<T>;
  (shown as { $r?: true }).$r = true;
  return {
    shown,
    choose(next) {
      const press = ++presses;
      clearTimeout(unanswered);
      hold({ value: next });
      unanswered = setTimeout(release, UNANSWERED);
      // Only the last of presses made before a frame reaches the app: the ones before it were never painted.
      afterPaint(() => {
        if (press === presses) void write(next);
      });
    },
  };
}
