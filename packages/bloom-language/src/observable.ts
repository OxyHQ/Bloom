import { useCallback, useSyncExternalStore } from 'react';

import { Observable } from './dom/observable';

// The class lives in the DOM runtime's directory, React-free, so the DOM renderer exports the
// same one (`/dom`); the React path adds the hook that subscribes a component.
export { Observable };

/**
 * Subscribes the calling view to `fields` of `model` (bloomc emits it with the fields the
 * view reads): the view draws again when one of them changes. Returns the fields'
 * version, which the view's caches depend on where they read the model as a whole.
 */
export function useObserved(model: Observable, fields: readonly string[]): number {
  const subscribe = useCallback(
    (listener: () => void) => model.$subscribe(fields, listener),
    [model, fields],
  );
  const version = useCallback(() => model.$version(fields), [model, fields]);
  return useSyncExternalStore(subscribe, version, version);
}
