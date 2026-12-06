// `@oxy.so/bloom-language/core`'s `defineTokens` on the DOM: an app's own tokens for values Bloom's scales lack
// (`defineTokens({ avatarSize: { row: 36 } })`). The DOM draws the value where a rung is named (a number is points, a
// string is a length as written), so the table is its own values: `tokens.avatarSize.row` is 36. The React renderer's
// is `tokens.ts`, which also gives each value an identity for its static chains; the DOM has no such chains.

/** The table as it is: each scale's names and their values. */
export function defineTokens<T extends Record<string, Record<string, unknown>>>(table: T): T {
  const out: Record<string, Record<string, unknown>> = {};
  for (const scale of Object.keys(table)) out[scale] = Object.freeze({ ...table[scale] });
  return Object.freeze(out) as T;
}
