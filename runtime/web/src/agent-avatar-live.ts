// A character the presets' baked files do not hold, on the DOM: one built from its parts (`shape`, `eyes`, `eyewear`,
// `accessory`, `eyeSpacing`, a gemie's own look) or any character in a mood (`.mood(.sad)`), drawn as the kit's
// `VectorCharacterAvatar` drew it: by the runtime's engine (`agent-avatar-engine/live.ts`) over its catalogue
// (`agent-avatar-catalog/`), both loaded the first time a page draws such a character. Its still and its loops are
// `Bav`s like a preset's file, so `Face` draws them with the same code; a loop's frames are made as they are first
// played and kept, shared by every avatar of the same look and mood.
import {
  type AvatarCharacter,
  type Bav,
  type BavClip,
  type BavClipName,
  CLIP_RECT,
} from './agent-avatar-bav';

export type AvatarMood = 'neutral' | 'sad';

/** Whether a character is drawn live: it is built from parts (or has no preset), or it is in a mood. */
export function drawsLive(character: AvatarCharacter, mood: AvatarMood | undefined): boolean {
  return (
    mood === 'sad' ||
    !character.preset ||
    !!character.shape ||
    !!character.eyes ||
    !!character.eyewear ||
    character.eyeSpacing != null
  );
}

/** The look the engine draws: the parts given, no paint (the face paints the body from the app's colour). */
function lookOf(character: AvatarCharacter): Record<string, string | number> {
  const look: Record<string, string | number> = {};
  for (const key of ['preset', 'shape', 'eyes', 'eyewear', 'accessory', 'eyeSpacing'] as const) {
    const value = character[key];
    if (value != null && value !== '') look[key] = value;
  }
  return look;
}

/** One name per look and mood: the cache's key. */
export function liveKey(character: AvatarCharacter, mood: AvatarMood | undefined): string {
  return JSON.stringify([lookOf(character), mood === 'sad' ? 'sad' : 'neutral']);
}

type Engine = typeof import('./agent-avatar-engine/live');
type Loader = import('./agent-avatar-engine/vector-types').VectorAssetLoader;
let engine: Promise<{ live: Engine; loader: Loader }> | undefined;

/** The engine and the catalogue's loader, loaded once, the first time a live character is drawn. */
function loadEngine(): Promise<{ live: Engine; loader: Loader }> {
  engine ??= Promise.all([
    import('./agent-avatar-engine/live'),
    import('./agent-avatar-engine/vector-asset-files'),
    import('./agent-avatar-catalog/index.generated'),
  ]).then(([live, files, catalog]) => ({
    live,
    loader: files.vectorAssetLoaderFromFiles(catalog.CATALOG_MANIFEST, (path) => {
      const load = catalog.CATALOG_FILES[path];
      return load
        ? load().then((m) => m.default)
        : Promise.reject(new Error(`No avatar asset ${path}`));
    }),
  }));
  return engine;
}

const shapeOf = (texts: readonly string[]) => (shape: number) =>
  shape === 0 ? '' : (texts[shape - 1] ?? '');

const loaded = new Map<string, Promise<Bav | undefined>>();
const peeked = new Map<string, Bav>();

/** A live character's still or loops, made once per look and mood; `undefined` for a look the catalogue cannot draw. */
export function loadLive(
  character: AvatarCharacter,
  mood: AvatarMood | undefined,
  kind: 'loops' | 'still',
): Promise<Bav | undefined> {
  const key = `${liveKey(character, mood)}/${kind}`;
  let known = loaded.get(key);
  if (!known) {
    const look = lookOf(character);
    const sad = mood === 'sad' ? 'sad' : undefined;
    known = loadEngine()
      .then(async ({ live, loader }): Promise<Bav> => {
        if (kind === 'still') {
          const still = await live.liveStill(look, loader, sad);
          const path = shapeOf(still.pack.texts);
          return {
            body: still.body,
            slots: still.pack.slots,
            clips: {},
            stills: new Map([[still.accessory, still.entries]]),
            path,
            clipPath: (shape) => (shape === 0 ? '' : CLIP_RECT + path(shape)),
          };
        }
        const loops = await live.liveLoops(look, loader, sad);
        const path = shapeOf(loops.pack.texts);
        const clips: Partial<Record<BavClipName, BavClip>> = {};
        for (const [name, clip] of Object.entries(loops.clips) as [BavClipName, BavClip][])
          clips[name] = {
            duration: clip.duration,
            count: clip.count,
            frame: (grid) => loops.frame(name, grid),
          };
        return {
          body: loops.body,
          slots: loops.pack.slots,
          clips,
          stills: new Map(),
          path,
          clipPath: (shape) => (shape === 0 ? '' : CLIP_RECT + path(shape)),
        };
      })
      .then(
        (bav) => {
          peeked.set(key, bav);
          return bav;
        },
        () => undefined,
      );
    loaded.set(key, known);
  }
  return known;
}

/** A live character's still or loops if they are already made (no waiting). */
export function peekLive(
  character: AvatarCharacter,
  mood: AvatarMood | undefined,
  kind: 'loops' | 'still',
): Bav | undefined {
  return peeked.get(`${liveKey(character, mood)}/${kind}`);
}
