import type { PlaybackSession } from './types';

interface Claim {
  owner: object;
  onSuperseded: () => void;
}

/**
 * Create once per app, outside render. Pass the same session to audio previews
 * and to any other player that should yield on an explicit play gesture.
 */
export function createPlaybackSession(): PlaybackSession {
  let current: Claim | undefined;
  const listeners = new Set<() => void>();

  function publish() {
    for (const listener of listeners) listener();
  }

  return {
    claim(owner, onSuperseded) {
      const previous = current;
      const claim = { owner, onSuperseded };
      // Install first. A pause callback can synchronously release its old
      // claim, or a third player can start before that callback returns.
      current = claim;
      function release() {
        if (current !== claim) return;
        current = undefined;
        publish();
      }
      if (previous?.owner !== owner) {
        try {
          previous?.onSuperseded();
          if (current === claim) publish();
        } catch (error) {
          release();
          throw error;
        }
      }
      return release;
    },
    hasOther(owner) {
      return current !== undefined && current.owner !== owner;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
