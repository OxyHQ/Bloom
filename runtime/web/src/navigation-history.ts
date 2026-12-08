// The history a navigator keeps (`docs/panel-navigation.mdx`): a tape of entries and the place on it. Pure values, no DOM and no browser: the same shape a
// `NavigationStack` saves, a `NavigationPanel` is given back (a controlled history), and a Deck keeps with each panel.
//
//   entries  [a, b, c]  index 1   the screen in front is b; `forward()` goes to c, `push(d)` throws c away: [a, b, d]
//
// An entry is `{ key, path }`: its `key` is unique in the history and never empty (a screen's scroll place and focus are kept by it), its `path` is the address the
// app's routes name (`/c/42`, `/@pepe`), so a history is plain data a host can store (JSON) and read back into the same screens.

/** One screen of a history. `route` is the live value the screen was opened with: memory only, never saved (the path says the same). */
export interface HistoryEntry {
  readonly key: string;
  readonly path: string;
  readonly route?: unknown;
}

/** A history: its entries and the place in front. */
export interface NavigationState {
  readonly entries: readonly HistoryEntry[];
  readonly index: number;
}

/** What a history is saved as: each entry's `key` and `path` alone. */
export function serializeHistory(state: NavigationState): NavigationState {
  return {
    entries: state.entries.map(({ key, path }) => ({ key, path })),
    index: state.index,
  };
}

/**
 * A history made valid: an empty one is the `fallback`'s alone, its keys must be nonempty and unique (a duplicate would draw one screen twice and share its place),
 * and its index is a whole number inside the entries.
 */
export function normalizeHistory(state: NavigationState, fallback: HistoryEntry): NavigationState {
  const entries = state.entries.length > 0 ? state.entries : [fallback];
  const keys = new Set<string>();
  for (const entry of entries) {
    if (!entry.key || keys.has(entry.key))
      throw new Error('Bloom: the keys of a navigation history must be nonempty and unique');
    keys.add(entry.key);
  }
  const index = Number.isFinite(state.index) ? Math.floor(state.index) : 0;
  return { entries, index: Math.max(0, Math.min(entries.length - 1, index)) };
}

/** `entry` after the one in front; what was ahead of it is gone. */
export function pushed(state: NavigationState, entry: HistoryEntry): NavigationState {
  const entries = [...state.entries.slice(0, state.index + 1), entry];
  return { entries, index: entries.length - 1 };
}

/** `entry` in place of the one in front. */
export function replaced(state: NavigationState, entry: HistoryEntry): NavigationState {
  return {
    entries: state.entries.map((value, index) => (index === state.index ? entry : value)),
    index: state.index,
  };
}

/** The place `delta` entries from the front one (negative is back), kept inside the entries; the same state when it does not move. */
export function moved(state: NavigationState, delta: number): NavigationState {
  if (!Number.isFinite(delta)) return state;
  const index = Math.max(0, Math.min(state.entries.length - 1, state.index + Math.trunc(delta)));
  return index === state.index ? state : { entries: state.entries, index };
}

/** A key no entry has: `<scope>-<n>`, the next number that is free. */
export function freshKey(
  scope: string,
  entries: readonly HistoryEntry[],
  from: number,
): [string, number] {
  let n = from;
  let key: string;
  do key = `${scope}-${++n}`;
  while (entries.some((entry) => entry.key === key));
  return [key, n];
}
