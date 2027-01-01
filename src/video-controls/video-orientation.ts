/** A host may supply its existing Expo module. A player never changes
 * an unknown lock, since it would not be able to put it back. */
export interface VideoOrientation {
  readonly OrientationLock: { LANDSCAPE: number; OTHER: number; UNKNOWN: number };
  getOrientationLockAsync(): Promise<number>;
  lockAsync(lock: number): Promise<void>;
}

interface OrientationState {
  owners: number;
  before?: number;
  pending: Promise<void>;
}

const states = new WeakMap<VideoOrientation, OrientationState>();

// Rotation is asynchronous. Serialize acquire and restore per device so that
// rapid open/back/open and overlapping pictures cannot undo a later request.
export function requestVideoLandscape(driver: VideoOrientation) {
  const state: OrientationState = states.get(driver) ?? { owners: 0, pending: Promise.resolve() };
  states.set(driver, state);

  function sync() {
    state.pending = state.pending
      .then(async () => {
        if (!state.owners) {
          if (state.before === undefined) return;
          const before = state.before;
          state.before = undefined;
          await driver.lockAsync(before);
          return;
        }
        if (state.before !== undefined) return;
        const before = await driver.getOrientationLockAsync();
        const { LANDSCAPE, OTHER, UNKNOWN } = driver.OrientationLock;
        if (!state.owners || before === OTHER || before === UNKNOWN || before === LANDSCAPE) return;
        await driver.lockAsync(LANDSCAPE);
        state.before = before;
      })
      .catch(() => {
        // Locking may be unavailable in a split window. Playback remains usable.
      });
  }

  state.owners++;
  sync();
  return () => {
    state.owners--;
    sync();
  };
}
