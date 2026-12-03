import {
  resolveAvatarCharacter,
  type AvatarCharacter,
  type ResolvedAvatarCharacter,
} from './character';
import { composeVectorCharacter, VECTOR_REST_CLIPS } from './vector-compose';
import { renderVectorFrame } from './vector-frame';
import type { VectorAssetLoader, VectorFrame } from './vector-types';

interface PortraitCache {
  frames: Map<string, VectorFrame>;
  pending: Map<string, Promise<VectorFrame>>;
}
const catalogs = new WeakMap<VectorAssetLoader, PortraitCache>();
export const vectorPortraitKey = (character: AvatarCharacter) =>
  JSON.stringify(resolveAvatarCharacter(character));
export const peekVectorPortrait = (key: string, loader: VectorAssetLoader) =>
  catalogs.get(loader)?.frames.get(key);
/**
 * A shared resolution-independent SVG frame, with no animation clock or persistent raster. It is
 * the idle clip's first frame, so it loads the character at rest: no gesture tracks, no work parts.
 */
export function loadVectorPortrait(
  character: AvatarCharacter,
  loader: VectorAssetLoader,
): Promise<VectorFrame> {
  return loadResolvedVectorPortrait(resolveAvatarCharacter(character), loader);
}

export function loadResolvedVectorPortrait(
  character: ResolvedAvatarCharacter,
  loader: VectorAssetLoader,
): Promise<VectorFrame> {
  let cache = catalogs.get(loader);
  if (!cache) {
    cache = { frames: new Map(), pending: new Map() };
    catalogs.set(loader, cache);
  }
  const { frames, pending } = cache;
  const key = JSON.stringify(character);
  const frame = frames.get(key);
  if (frame) return Promise.resolve(frame);
  const existing = pending.get(key);
  if (existing) return existing;
  const result = composeVectorCharacter(character, loader, VECTOR_REST_CLIPS)
    .then((asset) => {
      const frame = renderVectorFrame(asset, { action: 'idle', time: 0 });
      frames.set(key, frame);
      if (frames.size > 128) frames.delete(frames.keys().next().value!);
      return frame;
    })
    .finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}
