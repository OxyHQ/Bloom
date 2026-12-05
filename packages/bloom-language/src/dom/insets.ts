// `@Environment(\.safeAreaInsets)` and `@Environment(\.contentInsets)` on the DOM (ADR 0004): the
// std's `EdgeInsets` as getters, what the React path reads with `useSafeAreaEdgeInsets()` and
// `useContentEdgeInsets()`.
//
// The device's safe area is read as react-native-safe-area-context's web provider reads it, so the
// two renderers agree to the pixel: a hidden fixed element padded by `env(safe-area-inset-*)`, its
// computed padding read whole (`parseInt`) when it changes (a padding transition's end) and on
// every resize. `leading` is the left inset and `trailing` the right one, as on the React path.

import { $env, type EnvironmentKey } from './environment';
import { $r, $signal, type Getter } from './reactive';

/** The std's `EdgeInsets`, as `@Environment(\.safeAreaInsets)` gives it. */
export interface EdgeInsets {
  readonly top: number;
  readonly leading: number;
  readonly bottom: number;
  readonly trailing: number;
}

/**
 * The chrome a screen draws over its content, each side already holding the safe area under it
 * (Bloom `Screen`'s `topInset`/`bottomInset`): what a screen provides for `contentInsets()`.
 */
export const screenInsets: EnvironmentKey<ScreenInsets | null> = Object.freeze({
  name: '$screenInsets',
  defaultValue: null,
});

/** A screen's chrome: its top toolbar above and its bottom bar below. */
export interface ScreenInsets {
  readonly top: number;
  readonly bottom: number;
}

const NONE: EdgeInsets = Object.freeze({ top: 0, leading: 0, bottom: 0, trailing: 0 });

const same = (a: EdgeInsets, b: EdgeInsets): boolean =>
  a.top === b.top && a.leading === b.leading && a.bottom === b.bottom && a.trailing === b.trailing;

let device: Getter<EdgeInsets> | null = null;

/** The probe's padding, `env(safe-area-inset-*)` resolved (`constant()` on old WebKit). */
function probe(): HTMLElement {
  const fn = globalThis.CSS?.supports?.('top: constant(safe-area-inset-top)') ? 'constant' : 'env';
  const element = document.createElement('div');
  const { style } = element;
  Object.assign(style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '0',
    height: '0',
    zIndex: '-1',
    overflow: 'hidden',
    visibility: 'hidden',
    transitionDuration: '0.05s',
    transitionProperty: 'padding',
    transitionDelay: '0s',
  });
  style.paddingTop = `var(--bl-unconsumed-safe-top, ${fn}(safe-area-inset-top))`;
  style.paddingBottom = `${fn}(safe-area-inset-bottom)`;
  style.paddingLeft = `${fn}(safe-area-inset-left)`;
  style.paddingRight = `${fn}(safe-area-inset-right)`;
  element.setAttribute('aria-hidden', 'true');
  return element;
}

/**
 * `@Environment(\.safeAreaInsets)`: the device's safe area, the same object while it holds, so
 * what reads it draws again only when it changes. One probe for the page, made on the first read.
 */
export function safeAreaInsets(): Getter<EdgeInsets> {
  if (device !== null) return device;
  if (typeof document === 'undefined') return $r(() => NONE);
  const element = probe();
  (document.body ?? document.documentElement).appendChild(element);
  const read = (): EdgeInsets => {
    const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getComputedStyle(element);
    const whole = (v: string) => (v ? Number.parseInt(v, 10) || 0 : 0);
    return {
      top: whole(paddingTop),
      leading: whole(paddingLeft),
      bottom: whole(paddingBottom),
      trailing: whole(paddingRight),
    };
  };
  const [insets, setInsets] = $signal(read());
  const update = () => {
    const next = read();
    if (!same(insets(), next)) setInsets(next);
  };
  element.addEventListener('transitionend', update);
  window.addEventListener('resize', update);
  device = insets;
  return insets;
}

/**
 * `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear, the safe area plus the
 * chrome the screen around it draws over its content (`screenInsets`); outside a screen, the safe
 * area alone. The same object while it holds.
 */
export function contentInsets(): Getter<EdgeInsets> {
  const safe = safeAreaInsets();
  const screen = $env(screenInsets);
  let last: EdgeInsets = NONE;
  return $r(() => {
    const s = safe();
    const chrome = screen();
    if (chrome === null) return s;
    const next = {
      top: Math.max(chrome.top, s.top),
      leading: s.leading,
      bottom: Math.max(chrome.bottom, s.bottom),
      trailing: s.trailing,
    };
    if (!same(last, next)) last = next;
    return last;
  });
}
