import type { MediaPlaybackSession } from './types';

interface Claim {
  owner: object;
  preview: boolean;
  onSuperseded: () => void;
}

/**
 * Create once per app, outside render. Pass the same session to audio previews
 * and to any other player that should yield on an explicit play gesture.
 */
export function createPlaybackSession(): MediaPlaybackSession {
  let current: Claim | undefined;
  const listeners = new Set<() => void>();

  function publish() {
    for (const listener of listeners) listener();
  }

  function acquire(owner: object, onSuperseded: () => void, preview: boolean) {
    const previous = current;
    const claim = { owner, onSuperseded, preview };
    // Install first. Pausing may synchronously release the old claim or
    // start a third player. Late releases must never silence the new owner.
    current = claim;
    function release() {
      if (current !== claim) return;
      current = undefined;
      if (!preview) publish();
    }
    if (previous?.owner !== owner || previous.preview !== preview) {
      try {
        previous?.onSuperseded();
        if (!preview && current === claim) publish();
      } catch (error) {
        release();
        throw error;
      }
    }
    return release;
  }

  return {
    claim: (owner, onSuperseded) => acquire(owner, onSuperseded, false),
    claimPreview(owner, onSuperseded) {
      if (current && !current.preview) return undefined;
      const release = acquire(owner, onSuperseded, true);
      // A superseded preview may have started foreground playback.
      return current?.preview && current.owner === owner ? release : undefined;
    },
    hasOther(owner) {
      return current !== undefined && !current.preview && current.owner !== owner;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
