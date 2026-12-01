// An app's own tokens on the DOM (ADR 0004): `defineTokens({ avatarSize: { card: 36 } })`, a
// measurement Bloom's scales lack, named once and still a name at each call site. The React path's
// `defineTokens` (`tokens.ts`) wraps each in an `AppToken` its style caches key on; the DOM has no
// such caches, so a token is the value the modifier that takes it reads:
//
// - `space`, `iconSize`, `avatarSize`: the number of points (`.padding`, `Icon.size`, `Avatar.size`
//   read a number as points);
// - `leading`: the ratio as a string (`.leading("1.4")`), so the line is that much of its font, as
//   the React path's `ofSize` makes it (a number would be pixels there);
// - `color`: the colour as written (a hex, an `rgb()`), painted as it is in both schemes;
// - `motion`: Bloom's `MotionSpec`.

/** What one scale's token is on the DOM. */
type DomToken<S, V> = S extends 'leading' ? string : V;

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
          : typeof value === 'object' && value !== null
            ? Object.freeze({ ...value })
            : value;
    }
    out[scale] = Object.freeze(named);
  }
  return Object.freeze(out) as DomTokenTable<T>;
}
