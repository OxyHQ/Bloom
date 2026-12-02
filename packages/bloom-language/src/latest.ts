import { useInsertionEffect } from 'react';

/**
 * A `@State` instance's callbacks given again on each render (React's "latest ref"): bloomc
 * calls it after a `@State` whose class's `init` took closures that read the render (a
 * `Mutation`'s `onSuccess:` reading a prop), so the instance, built once, calls the closures
 * of the last committed render and keeps its own state (`isPending`, `error`).
 *
 * The fields are `@ObservationIgnored`: a plain write that never notifies, so it never schedules
 * a render. It is written when the render commits, before any effect runs, so a render React
 * throws away never reaches the instance.
 */
export function useLatest<T extends object>(target: T, fields: Partial<T>): void {
  useInsertionEffect(() => {
    Object.assign(target, fields);
  });
}
