import { useCallback, useRef, useState } from 'react';
import { useIsomorphicLayoutEffect } from '../theme/use-isomorphic-layout-effect';
import type { AudioPreviewController, AudioPreviewOptions, AudioPreviewStatus } from './types';

/**
 * A lazy, replayable clip. Loading and playing both yield to the next explicit
 * playback gesture. A stale event from a disposed player cannot stop its successor.
 */
export function useAudioPreview(
  source: string | undefined,
  { session, start, onError }: AudioPreviewOptions,
): AudioPreviewController {
  const [phase, setPhase] = useState<'idle' | 'loading' | 'playing'>('idle');
  const active = useRef<(() => void) | undefined>(undefined);
  const stop = useCallback(() => active.current?.(), []);
  useIsomorphicLayoutEffect(() => stop, [source, session, stop]);

  const toggle = useCallback(() => {
    if (active.current) {
      stop();
      return;
    }
    if (!source) return;

    let release: (() => void) | undefined;
    let dispose: (() => void) | undefined;

    function finish() {
      if (active.current !== finish) return;
      active.current = undefined;
      setPhase('idle');
      try {
        dispose?.();
      } catch (error) {
        onError?.(error);
      } finally {
        release?.();
      }
    }

    function update(status: AudioPreviewStatus) {
      if (active.current !== finish) return;
      if (status === 'playing' || status === 'loading') {
        setPhase(status);
        return;
      }
      finish();
      if (typeof status === 'object') onError?.(status.error);
    }

    active.current = finish;
    setPhase('loading');
    try {
      release = session.claim(finish, finish);
      if (active.current !== finish) {
        release();
        return;
      }
      dispose = start(source, update);
      // Some transports can report end/error before start returns.
      if (active.current !== finish) dispose();
    } catch (error) {
      finish();
      onError?.(error);
    }
  }, [session, source, start, onError, stop]);

  return { isPlaying: phase === 'playing', isLoading: phase === 'loading', toggle, stop };
}
