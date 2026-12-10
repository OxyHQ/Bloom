// A character the presets' baked files do not hold (one built from its parts, or any character in a mood), drawn by this
// engine while a page plays it, as the kit's `VectorCharacterAvatar` and `vector-loop.ts` drew one: each frame on the
// 30 fps grid of its clip is projected the first time it is shown and kept, so a loop costs the engine once. The frames
// are kept as a baked file's are (`FramePack`: the paths' paints, the shapes, `[slot, outline, clip, opacity]` lists), so
// a host draws a live character with the code that draws a preset. Platform neutral: the DOM's `agent-avatar-live.ts`
// gives it the catalogue's loader.
//
// A sad character is the kit's mood (`vector-mood.ts`) laid over every clip, settled; `decline` is the head shake the mood
// starts with: the idle clip under the shake while the droop sets in, `VECTOR_DECLINE_SECONDS` long.
import { BAKED_ACCESSORIES, type Entry, FramePack, GRID_FPS } from './bake';
import { type AvatarCharacter, avatarBodyHex, resolveAvatarCharacter } from './character';
import { composeVectorCharacter, loadVectorGeometry } from './vector-compose';
import { renderVectorFrame, type VectorFrameOptions } from './vector-frame';
import {
  type AgentAvatarMood,
  advanceVectorMood,
  initialVectorMood,
  settleVectorMood,
  VECTOR_DECLINE_SECONDS,
  vectorMoodFrame,
} from './vector-mood';
import type { VectorAction, VectorAssetLoader, VectorData } from './vector-types';

/** A live character's clips: the three authored ones and, in a sad mood, the shake it starts with. */
export type LiveClipName = VectorAction | 'decline';

/** A clip's length and its frames on the grid. */
export interface LiveClip {
  readonly duration: number;
  readonly count: number;
}

/** A character at rest: its still, made at once. */
export interface LiveStill {
  /** The body paint the character is drawn in when the app names none. */
  readonly body: string;
  readonly pack: FramePack;
  /** The accessory the still wears, as an index of `BAKED_ACCESSORIES`. */
  readonly accessory: number;
  readonly entries: readonly Entry[];
}

/** A character's clips, each frame made the first time it is asked for. */
export interface LiveLoops {
  readonly body: string;
  readonly pack: FramePack;
  readonly clips: Readonly<Partial<Record<LiveClipName, LiveClip>>>;
  /** The paths of grid frame `grid` of `clip`. */
  frame(clip: LiveClipName, grid: number): readonly Entry[];
}

/**
 * The character the engine draws: the look's parts as given, its paint left to the host (which paints the body from
 * the app's colour); a character with no preset is resolved in a named paint, as one must be. Throws on a part the
 * catalogue does not have.
 */
function resolved(look: AvatarCharacter) {
  const { color: _color, bodyColor: _bodyColor, ...parts } = look;
  return resolveAvatarCharacter(parts.preset === undefined ? { ...parts, color: 'blue' } : parts);
}

/** What a frame is drawn with in `mood`, `since` seconds after the mood began (`Infinity`: settled). */
function moodFrame(
  asset: VectorData,
  mood: AgentAvatarMood | undefined,
  since: number,
): Partial<VectorFrameOptions> {
  if (mood !== 'sad') return {};
  const state = initialVectorMood(mood);
  if (since === Number.POSITIVE_INFINITY) settleVectorMood(state, mood);
  else advanceVectorMood(state, mood, since);
  return vectorMoodFrame(asset, undefined, { yaw: 0, pitch: 0 }, state);
}

/** The character at rest (the first frame of its idle, its mood settled): one load of the idle clip, one frame. */
export async function liveStill(
  look: AvatarCharacter,
  loader: VectorAssetLoader,
  mood?: AgentAvatarMood,
): Promise<LiveStill> {
  const character = resolved(look);
  const geometry = await loadVectorGeometry(character, loader, ['idle']);
  const asset = await composeVectorCharacter(character, loader, ['idle']);
  const pack = new FramePack();
  const drawn = renderVectorFrame(asset, {
    action: 'idle',
    time: 0,
    ...moodFrame(asset, mood, Number.POSITIVE_INFINITY),
  });
  return {
    body: avatarBodyHex(character),
    pack,
    accessory: BAKED_ACCESSORIES.indexOf(character.accessory as (typeof BAKED_ACCESSORIES)[number]),
    entries: pack.frame(drawn, geometry, character.eyes),
  };
}

/** The character's clips, composed once; a frame is projected the first time it is asked for, then kept. */
export async function liveLoops(
  look: AvatarCharacter,
  loader: VectorAssetLoader,
  mood?: AgentAvatarMood,
): Promise<LiveLoops> {
  const character = resolved(look);
  const geometry = await loadVectorGeometry(character, loader);
  const asset = await composeVectorCharacter(character, loader);
  const pack = new FramePack();
  const clips: Partial<Record<LiveClipName, LiveClip>> = {};
  for (const name of ['idle', 'reaction', 'work'] as const) {
    const duration = asset.clips[name].duration;
    clips[name] = { duration, count: Math.max(1, Math.round(duration * GRID_FPS)) };
  }
  if (mood === 'sad')
    clips.decline = {
      duration: VECTOR_DECLINE_SECONDS,
      count: Math.round(VECTOR_DECLINE_SECONDS * GRID_FPS),
    };
  const made = new Map<string, readonly Entry[]>();
  return {
    body: avatarBodyHex(character),
    pack,
    clips,
    frame(name, grid) {
      const key = `${name}:${grid}`;
      let entries = made.get(key);
      if (!entries) {
        const clip = clips[name]!;
        const time = (grid * clip.duration) / clip.count;
        const drawn =
          name === 'decline'
            ? renderVectorFrame(asset, { action: 'idle', time, ...moodFrame(asset, mood, time) })
            : renderVectorFrame(asset, {
                action: name,
                time,
                ...moodFrame(asset, mood, Number.POSITIVE_INFINITY),
              });
        entries = pack.frame(drawn, geometry, character.eyes);
        made.set(key, entries);
      }
      return entries;
    },
  };
}
