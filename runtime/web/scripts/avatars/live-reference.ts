// Writes the frames the DOM's live engine (`src/agent-avatar-engine/live.ts`) draws for a few characters built from their parts
// and in a mood, as the Kotlin engine's test data (`compiler/crates/native/tests/android/avatar-live-reference.bin`): the Robolectric
// test `AvatarLiveTest` draws the same characters with `AvatarLive.kt` and compares them, path by path.
//   bun runtime/web/scripts/avatars/live-reference.ts [--check]
//
// Format (deflated, zlib): `varint` cases, each `str` name, the look (`str` preset, shape, eyes, eyewear, accessory, "" for none;
// f64 eyeSpacing, NaN for none; u8 sad), varint frames, each u8 clip (0 idle, 1 reaction, 2 work, 3 decline; 255 the still),
// varint grid, varint entries, each u8 paint, rgb fill, f64 fillOpacity, u8 glint, u8 stroke kind (0 none, 1 its fill, 2 a colour),
// rgb stroke, f64 strokeWidth, u8 opacity, then the outline and the clip as the baker codes a shape (varint length, then its bytes;
// length 0 for none).
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import type { Entry, FramePack } from '../../src/agent-avatar-engine/bake';
import { type LiveClipName, liveLoops, liveStill } from '../../src/agent-avatar-engine/live';
import {
  type VectorAssetManifest,
  vectorAssetLoaderFromFiles,
} from '../../src/agent-avatar-engine/vector-asset-files';

const here = (path: string) => new URL(path, import.meta.url).pathname;
const ASSETS_DIR = here('../../../assets/avatar-vectors/');
const OUT = here('../../../../compiler/crates/native/tests/android/avatar-live-reference.bin');
const check = process.argv.includes('--check');

const readJson = async (path: string) => JSON.parse(await readFile(ASSETS_DIR + path, 'utf8'));
const loader = vectorAssetLoaderFromFiles(
  (await readJson('manifest.json')) as VectorAssetManifest,
  readJson,
);

type Look = {
  preset?: string;
  shape?: string;
  eyes?: string;
  eyewear?: string;
  accessory?: string;
  eyeSpacing?: number;
};
/** The characters, and the grid frames of their loops compared beside the still. */
const CASES: { name: string; look: Look; sad?: boolean; frames: [LiveClipName, number][] }[] = [
  {
    name: "a preset's parts written out",
    look: {
      shape: 'rounded_diamond',
      eyes: 'oval',
      eyewear: 'classic_sunglasses',
      accessory: 'none',
    },
    frames: [
      ['idle', 45],
      ['reaction', 20],
      ['work', 60],
    ],
  },
  {
    name: 'a bot body with eyes, eyewear and an accessory of its own',
    look: { shape: 'bot_heart', eyes: 'clippo', eyewear: 'monocle', accessory: 'crown' },
    frames: [
      ['idle', 40],
      ['reaction', 30],
    ],
  },
  {
    name: 'eyes on a circle',
    look: { shape: 'circle', eyes: 'sparkle_capsules', eyewear: 'none', accessory: 'none' },
    frames: [],
  },
  {
    name: 'one eye on a circle',
    look: { shape: 'circle', eyes: 'cyclops', eyewear: 'none', accessory: 'none' },
    frames: [],
  },
  {
    name: 'a shape with its eyes spaced and a bow',
    look: {
      shape: 'heart',
      eyes: 'dots',
      eyewear: 'tall_oval_frames',
      accessory: 'bow',
      eyeSpacing: 1.3,
    },
    frames: [],
  },
  {
    name: 'a look that is a template',
    look: {
      shape: 'six_lobed_flower',
      eyes: 'sleepy_lids',
      eyewear: 'none',
      accessory: 'felipe_beret',
    },
    frames: [['idle', 20]],
  },
  {
    name: 'a preset, sad',
    look: { preset: 'gus' },
    sad: true,
    frames: [
      ['decline', 12],
      ['idle', 30],
    ],
  },
  {
    name: 'a look of its own, sad',
    look: { shape: 'rounded_cube', eyes: 'oval', eyewear: 'none', accessory: 'none' },
    sad: true,
    frames: [['decline', 20]],
  },
];

const bytes: number[] = [];
const u8 = (n: number) => bytes.push(n & 0xff);
const varint = (n: number) => {
  let v = n;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
};
const f64 = (n: number) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, n, true);
  for (let i = 0; i < 8; i++) bytes.push(view.getUint8(i));
};
const str = (s: string) => {
  const encoded = new TextEncoder().encode(s);
  varint(encoded.length);
  bytes.push(...encoded);
};
const rgb = (hex: string | undefined) => {
  const n = hex ? Number.parseInt(hex.slice(1), 16) : 0;
  u8(n >> 16);
  u8(n >> 8);
  u8(n);
};
const shape = (pack: FramePack, index: number) => {
  const encoded = index === 0 ? new Uint8Array() : pack.shapes[index - 1]!;
  varint(encoded.length);
  bytes.push(...encoded);
};
const frame = (pack: FramePack, clip: number, grid: number, entries: readonly Entry[]) => {
  u8(clip);
  varint(grid);
  varint(entries.length);
  for (const entry of entries) {
    const slot = pack.slots[entry.slot]!;
    u8(slot.paint);
    rgb(slot.fill);
    f64(slot.fillOpacity);
    u8(slot.glint ? 1 : 0);
    u8(slot.stroke === undefined ? 0 : slot.stroke === 'fill' ? 1 : 2);
    rgb(slot.stroke === undefined || slot.stroke === 'fill' ? undefined : slot.stroke);
    f64(slot.strokeWidth);
    u8(entry.opacity);
    shape(pack, entry.d);
    shape(pack, entry.clip);
  }
};

const CLIPS: LiveClipName[] = ['idle', 'reaction', 'work', 'decline'];
varint(CASES.length);
for (const { name, look, sad, frames } of CASES) {
  str(name);
  for (const part of ['preset', 'shape', 'eyes', 'eyewear', 'accessory'] as const)
    str(look[part] ?? '');
  f64(look.eyeSpacing ?? Number.NaN);
  u8(sad ? 1 : 0);
  varint(1 + frames.length);
  const mood = sad ? 'sad' : undefined;
  // `AvatarCharacter`'s ids are checked by the engine itself.
  const character = look as Parameters<typeof liveStill>[0];
  const still = await liveStill(character, loader, mood);
  frame(still.pack, 255, 0, still.entries);
  const loops = await liveLoops(character, loader, mood);
  for (const [clip, grid] of frames)
    frame(loops.pack, CLIPS.indexOf(clip), grid, loops.frame(clip, grid));
}
const out = deflateSync(Uint8Array.from(bytes), { level: 9 });

if (check) {
  const onDisk = await readFile(OUT).catch(() => undefined);
  if (!onDisk || Buffer.compare(onDisk, out) !== 0)
    throw new Error('Regenerate compiler/crates/native/tests/android/avatar-live-reference.bin');
} else await writeFile(OUT, out);
console.log(`${CASES.length} characters, ${(out.length / 1024).toFixed(0)} KiB`);
