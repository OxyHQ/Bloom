import { useEffect, useReducer } from 'react';

/**
 * A part of a component that is shown only after an interaction (an open
 * popover, a toast on screen). Its module is imported the first time it is
 * needed, so a web bundler puts it in its own chunk instead of the boot bundle.
 * Once loaded it renders synchronously, like a static import.
 *
 * Native links it statically instead (`loadedPart` in a `.native.ts` loader):
 * an app's native bundle is one file, so a lazy part would only add a frame.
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

/** A part that is already linked: `current()` has it from the first render. */
export function loadedPart<T>(value: T): LazyPart<T> {
  const loaded = Promise.resolve(value);
  return { current: () => value, load: () => loaded };
}

/** Starts a load nobody waits on; a failure is reported and a later load tries again. */
export function warmPart<T>(part: LazyPart<T>): void {
  if (part.current() !== undefined) return;
  part.load().catch(reportLoadFailure);
}

function reportLoadFailure(error: unknown) {
  console.warn('[bloom] a part could not be loaded; it is tried again when next needed.', error);
}

type IdleWindow = {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/**
 * Loads the part once the app is idle after its first render, so it is ready
 * before anyone needs it (a toast reporting that the network went away) while
 * staying out of the boot bundle.
 */
export function useWarmWhenIdle<T>(part: LazyPart<T>): void {
  useEffect(() => {
    if (part.current() !== undefined) return;
    const idle = globalThis as IdleWindow;
    if (typeof idle.requestIdleCallback === 'function') {
      const handle = idle.requestIdleCallback(() => warmPart(part), { timeout: 5000 });
      return () => idle.cancelIdleCallback?.(handle);
    }
    const timer = setTimeout(() => warmPart(part), 2000);
    return () => clearTimeout(timer);
  }, [part]);
}

/**
 * The part once `needed` has been true, and `undefined` until its module has
 * loaded. A render that needs it starts the import. A failed load is reported,
 * never thrown into the tree: the caller keeps rendering without the part, and
 * the next time it is needed the load is tried again.
 */
export function useLazyPart<T>(part: LazyPart<T>, needed: boolean): T | undefined {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const value = part.current();
  useEffect(() => {
    if (!needed || value !== undefined) return;
    let live = true;
    part.load().then(() => {
      if (live) rerender();
    }, reportLoadFailure);
    return () => {
      live = false;
    };
  }, [part, needed, value]);
  return value;
}
