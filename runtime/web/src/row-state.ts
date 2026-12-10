// `@State` on the DOM (`$state`): a signal, and inside a `VirtualList`'s row one the list keeps for the row's key. The list gives a row's content
// back when it is far from the screen and draws it again when it comes near (`list.ts`); a state written while it was drawn (a "Show more"
// opened, a warning revealed, a poll read) is the same cell when it is drawn again, as SwiftUI keeps a `@State` for a `List` row's identity. The
// cells live as long as the row's key is in the list: a row that leaves the list takes them with it.
//
// A cell is found again by its state's name and type (`expanded:boolean`, what the compiler writes) and how many of that name the row's build
// made before it: a row draws the same views in the same order for the same item. Only what the row's build makes is kept: a state made later
// (a sheet opened from the row, a branch that appears after a press) is a plain signal, so nothing piles up while the row stays in the list.

import { $signal, context, type Getter } from './reactive';

type Cell = readonly [Getter<unknown>, (next: unknown) => unknown];

/** A row's cells, kept by the list for the row's key, and what its current build has made of each name. */
export interface RowState {
  readonly cells: Map<string, Cell>;
  readonly counts: Map<string, number>;
  /** The row's content is being built now: a state made outside its build is not the row's. */
  building: boolean;
}

/** A row's store, made once for its key. */
export function rowState(): RowState {
  return { cells: new Map(), counts: new Map(), building: false };
}

/** Builds a row's content with its store: each `@State` it makes is found again in `state`, and none made once `build` has returned. */
export function buildWithRowState<T>(state: RowState, build: () => T): T {
  state.counts.clear();
  state.building = true;
  try {
    return build();
  } finally {
    state.building = false;
  }
}

/** `@State var name: T = init`: the row's cell for `key` while a list row is built, else a new signal. */
export function $state<T>(key: string, init: T): readonly [Getter<T>, (next: T) => void] {
  const row = (context() as { rowState?: RowState } | null)?.rowState;
  if (!row?.building) return $signal(init);
  const nth = row.counts.get(key) ?? 0;
  row.counts.set(key, nth + 1);
  const at = `${key}#${nth}`;
  const kept = row.cells.get(at);
  if (kept) return kept as unknown as readonly [Getter<T>, (next: T) => void];
  const cell = $signal(init);
  row.cells.set(at, cell as unknown as Cell);
  return cell;
}
