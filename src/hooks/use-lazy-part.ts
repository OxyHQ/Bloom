import { useEffect, useReducer } from 'react';

/**
 * A part of a component that is shown only after an interaction (an open
 * popover, a toast on screen). Its module is imported the first time it is
 * needed, so a web bundler puts it in its own chunk instead of the boot bundle.
 * Once loaded it renders synchronously, like a static import.
 */
export interface LazyPart<T> {
  /** The loaded part, or `undefined` before the first load finishes. */
  readonly current: () => T | undefined;
  /** Starts the import once; every caller shares the same promise. */
  readonly load: () => Promise<T>;
}

export function lazyPart<T>(importPart: () => Promise<T>): LazyPart<T> {
  let value: T | undefined;
  let pending: Promise<T> | undefined;
  return {
    current: () => value,
    load: () => {
      pending ??= importPart().then(
        (loaded) => {
          value = loaded;
          return loaded;
        },
        (error: unknown) => {
          // A failed chunk request (offline, a deploy in between) may succeed later.
          pending = undefined;
          throw error;
        },
      );
      return pending;
    },
  };
}

/**
 * The part once `needed` has been true, and `undefined` until its module has
 * loaded. A render that needs it starts the import; nothing loads before that.
 */
export function useLazyPart<T>(part: LazyPart<T>, needed: boolean): T | undefined {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const value = part.current();
  useEffect(() => {
    if (!needed || value !== undefined) return;
    let live = true;
    part.load().then(
      () => {
        if (live) rerender();
      },
      () => {
        // Stay closed; the next time the part is needed starts a new request.
      },
    );
    return () => {
      live = false;
    };
  }, [part, needed, value]);
  return value;
}
