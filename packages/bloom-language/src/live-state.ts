import { type Dispatch, type SetStateAction, useRef, useState } from 'react';

/** A state's live value: what the last write set, read where a render's copy is stale. */
export interface LiveValue<T> {
  readonly current: T;
}

interface Live<T> {
  current: T;
  readonly set: Dispatch<SetStateAction<T>>;
}

/**
 * A `@State` read live, as SwiftUI and Kotlin read it: React's `useState`, and
 * beside it the value the last write set. An async function or a `Task` that a
 * render made reads the state through it, so a read after a write (or after an
 * `await`) sees the write, and not the value of the render that made the
 * closure. The setter writes both, and an updater function is applied to the
 * live value, so writes in one handler or task compose in order.
 */
export function useLiveState<T>(
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>, LiveValue<T>] {
  const [value, setValue] = useState(initial);
  const live = useRef<Live<T> | null>(null);
  if (live.current === null) {
    const box: Live<T> = {
      current: value,
      set: (next) => {
        box.current = typeof next === 'function' ? (next as (previous: T) => T)(box.current) : next;
        setValue(box.current);
      },
    };
    live.current = box;
  }
  const box = live.current;
  return [value, box.set, box];
}
