// An app's own tokens on the DOM (ADR 0004): `defineTokens({ avatarSize: { card: 36 } })`, a
// measurement Bloom's scales lack, named once and still a name at each call site. The React path's
// `defineTokens` (`tokens.ts`) wraps each in an `AppToken` its style caches key on; the DOM has no
// such caches, so a token is the value the modifier that takes it reads:
//
// - `space`, `iconSize`, `avatarSize`: the number of points (`.padding`, `Icon.size`, `Avatar.size`
//   read a number as points);
// - `leading`: the ratio as a string (`.leading("1.4")`), so the line is that much of its font, as
//   the React path's `ofSize` makes it (a number would be pixels there);
// - `color`: an `AppColor`, the colour as written wherever a colour is read as text (its
//   `toString`), and `.opacity(.half)` the same colour at that opacity, as on the React path;
// - `motion`: Bloom's `MotionSpec`.

import { opacity as OPACITY } from './tokens.generated';

/** An app's colour on the DOM: the colour as written, and the same colour at an opacity. */
export interface AppColor {
  readonly value: string;
  /** The colour at `opacity` (a rung of the opacity scale): a hex's alpha, an `rgba()`. */
  opacity(opacity: string): AppColor;
  toString(): string;
}

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** `color` at `opacity`, as the React path's `colorAtOpacity` paints it. */
function colorAtOpacity(color: string, opacity: number, name: string): string {
  const hex = HEX_COLOR.exec(color)?.[1];
  if (hex !== undefined) {
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const alpha = full.length === 8 ? Number.parseInt(full.slice(6), 16) / 255 : 1;
    const byte = Math.round(Math.fround(alpha * opacity) * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${full.slice(0, 6)}${byte}`;
  }
  const channels = /^rgba?\(([^)]*)\)$/
    .exec(color)?.[1]
    ?.split(',')
    .map((part) => part.trim());
  if (channels !== undefined && channels.length >= 3) {
    const [r, g, b, a = '1'] = channels;
    return `rgba(${r},${g},${b},${Number((Number(a) * opacity).toFixed(4))})`;
  }
  throw new Error(
    `[Bloom language] color.${name}.opacity(): a colour name has no channels to scale; declare it as a hex or an rgb().`,
  );
}

function appColor(name: string, value: string): AppColor {
  const made = new Map<string, AppColor>();
  const color: AppColor = Object.freeze({
    value,
    opacity(opacity: string): AppColor {
      let derived = made.get(opacity);
      if (derived === undefined) {
        const level = Number(OPACITY[opacity] ?? opacity);
        derived = appColor(`${name}/${opacity}`, colorAtOpacity(value, level, name));
        made.set(opacity, derived);
      }
      return derived;
    },
    toString: () => value,
  });
  return color;
}

/** What one scale's token is on the DOM. */
type DomToken<S, V> = S extends 'leading' ? string : S extends 'color' ? AppColor : V;

/** `defineTokens`' table, each token its DOM value. */
export type DomTokenTable<T> = {
  readonly [S in keyof T]: { readonly [K in keyof T[S]]: DomToken<S, T[S][K]> };
};

/** An app's tokens, by scale and name: each the value its modifier reads on the DOM. */
export function defineTokens<T extends Record<string, Record<string, unknown>>>(
  table: T,
): DomTokenTable<T> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [scale, entries] of Object.entries(table)) {
    const named: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(entries ?? {})) {
      named[name] =
        scale === 'leading'
          ? String(value)
          : scale === 'color'
            ? appColor(name, String(value))
            : typeof value === 'object' && value !== null
              ? Object.freeze({ ...value })
              : value;
    }
    out[scale] = Object.freeze(named);
  }
  return Object.freeze(out) as DomTokenTable<T>;
}
