import type { InstalledClient } from './query';

/**
 * The app's react-query client, handed to Bloom's query cache without loading
 * it: an app calls `connectQueryClient(queryClient)` as it starts, and the
 * cache (`query.ts`, in the chunk of the first `@Query` or `QueryCache` that
 * runs) installs it when it loads, or at once if it is loaded already. This
 * module imports no code, so the call costs a web boot chunk a few bytes,
 * not the cache.
 */

let connected: InstalledClient | undefined;
let apply: ((client: InstalledClient | undefined) => void) | undefined;

/**
 * During a port only: shares Bloom's query cache with the app's react-query
 * client (`QueryCache.install`), now or when the cache loads. Returns the
 * disconnect.
 */
export function connectQueryClient(client: InstalledClient): () => void {
  connected = client;
  apply?.(client);
  return () => {
    if (connected !== client) return;
    connected = undefined;
    apply?.(undefined);
  };
}

/** @internal The cache's side: called with the connected client now and on every change. */
export function bindQueryClient(bind: (client: InstalledClient | undefined) => void): void {
  apply = bind;
  if (connected) bind(connected);
}
