/**
 * Numeric design-token scales for the Oxy Unified Design Language.
 *
 * Platform-agnostic plain numbers and CSS strings: the authority Bloom's style
 * tokens (`styles/tokens.ts`), `tokens.json` and the Bloom language's spec read.
 * Keys are namespaced (`space-*`, `radius-*`, the typography role names,
 * `shadow-s/m`).
 */

/* -------------------------------------------------------------------------- */
/*  Spacing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Spacing scale (px). Consumed via every Tailwind spacing utility:
 * `p-space-8`, `px-space-16`, `gap-space-20`, `m-space-24`, `py-space-12`, …
 *
 * `screen-margin` is the standard page gutter (left/right inset). Default 20px —
 * the same rung as `space-20`, which is also the `Dialog` default `contentPadding`.
 *
 * THIS IS THE ONE PLACE A SPACING NUMBER IS WRITTEN DOWN. `styles/tokens.ts`'s
 * t-shirt-keyed `space` is a VIEW of this object, not a second copy: the class
 * vocabulary (`p-space-12`) and the inline-style vocabulary (`space.md`) name the
 * same rung in two spellings, and neither can drift from the other.
 */
export const SPACING = {
  'space-2': 2,
  'space-4': 4,
  'space-8': 8,
  'space-12': 12,
  'space-16': 16,
  'space-20': 20,
  'space-24': 24,
  'space-32': 32,
  'space-40': 40,
  'space-60': 60,
  'screen-margin': 20,
} as const;

/* -------------------------------------------------------------------------- */
/*  Radius                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Corner-radius scale (px). Consumed via `rounded-radius-*`:
 * `rounded-radius-2` … `rounded-radius-28`, `rounded-radius-max` (pill / circle).
 *
 * Same rule as `SPACING`: the one place a radius number is written down, viewed
 * under t-shirt keys by `styles/tokens.ts`'s `borderRadius`.
 *
 * `radius-max` is 9999 and not 999. Both render identically everywhere Bloom can
 * reach — a corner radius is clamped to half the element's SMALLER dimension, so
 * the two only diverge on a control at least 1998px tall AND wide — but one
 * number had to win, this file is the authority, and 9999 is the idiom the old
 * `rounded-radius-max` utility published all along.
 */
export const RADIUS = {
  'radius-0': 0,
  'radius-2': 2,
  'radius-4': 4,
  'radius-8': 8,
  'radius-12': 12,
  'radius-16': 16,
  'radius-20': 20,
  'radius-24': 24,
  'radius-28': 28,
  'radius-max': 9999,
} as const;
