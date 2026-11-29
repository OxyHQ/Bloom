/**
 * Whether the app is driven by a finger: native, or the web with a coarse primary pointer. A glass
 * button takes Apple's 44pt under a finger and 36 under a fine pointer (Bloom's
 * `floatingControlSize`, docs/control-sizing.mdx), and follows a change of input device.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

function coarseQuery(): MediaQueryList | undefined {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
  try {
    return window.matchMedia('(pointer: coarse)');
  } catch {
    return undefined;
  }
}

function subscribe(notify: () => void): () => void {
  const query = coarseQuery();
  if (query === undefined) return () => {};
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', notify);
    return () => query.removeEventListener('change', notify);
  }
  query.addListener(notify);
  return () => query.removeListener(notify);
}

function readCoarse(): boolean {
  return coarseQuery()?.matches ?? false;
}

/** A finger drives the app: native always, the web under `(pointer: coarse)`. */
export function useTouchInput(): boolean {
  const coarse = useSyncExternalStore(subscribe, readCoarse, () => false);
  return Platform.OS !== 'web' || coarse;
}
