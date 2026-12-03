import { resolveAvatarCharacter, type AvatarCharacter } from './character';
import { defaultVectorAssetLoader } from './default-catalog';
import { composeVectorCharacter, VECTOR_REST_CLIPS, vectorRestRecipe } from './vector-compose';
import { renderVectorFrame } from './vector-frame';
import { createVectorLoop, vectorLoopKey, vectorLoopTime, vectorLoopTracks } from './vector-loop';
import { vectorMoodFrame } from './vector-mood';
import { sampleVectorMotion } from './vector-motion';
import { sampleVectorPose } from './vector-pose';
import type { VectorAssetLoader, VectorFrame } from './vector-types';
import { avatarViewBox } from './vector-viewbox';
import {
  nativePaint,
  nativeVectorLoop,
  viewBoxNumbers,
  type NativeVectorLoop,
} from './VectorNativeSurface';

export type NativeAvatarRest = {
  key: string;
  /** The current character's real outlines. Draw this once when motion is reduced or the cache is cold. */
  firstFrame: NativeVectorLoop;
  /** Procedurally animated faces need their live renderer to move. */
  canLoop: boolean;
  /** Request only after a native cache miss. Cancelling when the last visible row leaves releases its grid. */
  loadLoop: (signal?: AbortSignal) => Promise<NativeVectorLoop | null>;
};

/** At most one author computes a frame per scheduled turn, even when a list mounts several at once. */
const work: (() => void)[] = [];
function yieldForFrame(): Promise<void> {
  return new Promise((resume) => {
    work.push(resume);
    if (work.length === 1) schedule();
  });
}
function schedule() {
  const next = () => {
    work.shift()?.();
    if (work.length) schedule();
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(next, { timeout: 100 });
  else setTimeout(next, 0);
}

/** Resolve once per visible author and catalog. Native and live surfaces share the same content key. */
export async function loadNativeAvatarRest(
  character: AvatarCharacter,
  catalog: VectorAssetLoader = defaultVectorAssetLoader,
): Promise<NativeAvatarRest> {
  const recipe = resolveAvatarCharacter(character);
  const asset = await composeVectorCharacter(recipe, catalog, VECTOR_REST_CLIPS);
  const clip = asset.clips.idle;
  const canLoop = !asset.referenceFace;
  const draw = (time: number): VectorFrame => {
    const motion = asset.referenceFace
      ? sampleVectorMotion({ personalityKey: recipe.shape, state: 'idle', stateTime: time, time })
      : undefined;
    return renderVectorFrame(asset, {
      action: 'idle',
      time,
      pose: sampleVectorPose(asset, 'idle', time),
      ...vectorMoodFrame(asset, motion, { yaw: 0, pitch: 0 }, undefined),
    });
  };
  const first = draw(0);
  const key = vectorLoopKey(
    createVectorLoop(clip.duration),
    vectorRestRecipe(recipe),
    clip,
    () => first,
  );
  const viewBox = avatarViewBox(first.viewBox);
  const firstFrame: NativeVectorLoop = {
    duration: clip.duration,
    length: 1,
    viewBox: viewBoxNumbers(viewBox),
    paths: first.paths.map((path) => ({
      ...nativePaint(path),
      fillOpacity: path.fillOpacity,
      d: [path.d],
      opacity: [path.opacity],
      ...(path.clip ? { clip: [path.clip] } : {}),
    })),
  };
  return {
    key,
    firstFrame,
    canLoop,
    async loadLoop(signal) {
      if (!canLoop || signal?.aborted) return null;
      const loop = createVectorLoop(clip.duration);
      loop.frames[0] = { drawing: first };
      loop.drawn = 1;
      for (let index = 1; index < loop.frames.length; index++) {
        await yieldForFrame();
        if (signal?.aborted) return null;
        loop.frames[index] = { drawing: draw(vectorLoopTime(loop, index)) };
        loop.drawn++;
      }
      const tracks = vectorLoopTracks(loop);
      return tracks ? nativeVectorLoop(tracks, viewBox) : null;
    },
  };
}
