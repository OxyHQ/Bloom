import { createContext, useLayoutEffect, useMemo } from 'react';
import { vectorSilhouettePath } from './vector-halo';
import type { VectorFrame } from './vector-types';

type Silhouette = { d: string; opacity: number };

/** Native SVG definitions are scoped to one root, so grouped cells share their drawn paths. */
export function createAvatarGroupFrames() {
  const frames = new Map<string, Silhouette>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    read: (id: string) => frames.get(id),
    subscribe(id: string, listener: () => void) {
      const subscribers = listeners.get(id) ?? new Set();
      subscribers.add(listener);
      listeners.set(id, subscribers);
      return () => {
        subscribers.delete(listener);
        if (subscribers.size === 0) listeners.delete(id);
      };
    },
    write(id: string, frame: Silhouette | undefined) {
      const current = frames.get(id);
      if (current?.d === frame?.d && current?.opacity === frame?.opacity) return;
      if (frame) frames.set(id, frame);
      else frames.delete(id);
      listeners.get(id)?.forEach((notify) => {
        notify();
      });
    },
  };
}

export const AvatarGroupFramesContext = createContext<ReturnType<
  typeof createAvatarGroupFrames
> | null>(null);

export function usePublishAvatarSilhouette(
  frames: ReturnType<typeof createAvatarGroupFrames> | null,
  id: string | undefined,
  frame: VectorFrame | undefined,
  opacity = 1,
) {
  const d = useMemo(
    () => (frames && id && frame ? vectorSilhouettePath(frame) : undefined),
    [frames, id, frame],
  );
  useLayoutEffect(() => {
    if (frames && id) frames.write(id, d ? { d, opacity } : undefined);
  }, [frames, id, d, opacity]);
  useLayoutEffect(() => {
    if (frames && id) return () => frames.write(id, undefined);
  }, [frames, id]);
}
