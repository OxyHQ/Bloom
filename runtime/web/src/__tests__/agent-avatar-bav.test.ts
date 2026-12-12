/** @jest-environment jsdom */
// BAV1 on the DOM: the decoder reads what the baker wrote, and what it reads is what the runtime's avatar engine draws.
import { inflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resolveAvatarCharacter } from '../agent-avatar-engine/character';
import {
  type VectorAssetManifest,
  vectorAssetLoaderFromFiles,
} from '../agent-avatar-engine/vector-asset-files';
import { composeVectorCharacter } from '../agent-avatar-engine/vector-compose';
import { renderVectorFrame } from '../agent-avatar-engine/vector-frame';
import {
  AVATAR_COLORS,
  bodyPaint,
  contrast,
  loadBav,
  paintSlots,
  setBavInflater,
  stillOf,
} from '../agent-avatar-bav';
import { normalizeAvatarSkinColor } from '../paint-engine/agent-avatar/skin-color';

const PRESETS = [
  'blue_beret',
  'alfred',
  'purple_heart',
  'lime_frog',
  'coral_monocle',
  'gus',
  'blue_spectacles',
  'lime_headphones',
  'clippo',
] as const;

const assets = join(resolve(__dirname, '../../..'), 'assets/avatar-vectors');
const vectorAssetLoader = vectorAssetLoaderFromFiles(
  JSON.parse(readFileSync(join(assets, 'manifest.json'), 'utf8')) as VectorAssetManifest,
  async (path: string): Promise<unknown> => JSON.parse(readFileSync(join(assets, path), 'utf8')),
);

beforeAll(() => setBavInflater((bytes) => new Uint8Array(inflateRawSync(bytes))));

/** The points of an SVG path of `M x y L x y … Z` subpaths. */
function points(d: string): number[][][] {
  return [...d.matchAll(/M([^MZ]*)Z/g)].map((m) =>
    m[1]!.split('L').map((p) => p.trim().split(/\s+/).map(Number)),
  );
}

describe('BAV1 decoder', () => {
  it.each(PRESETS)(
    '%s: the idle frame 0 is the frame the engine draws, to within 1/16 unit',
    async (preset) => {
      const bav = (await loadBav(preset, 'loops'))!;
      const asset = await composeVectorCharacter(
        resolveAvatarCharacter({ preset }),
        vectorAssetLoader,
      );
      const expected = renderVectorFrame(asset, { action: 'idle', time: 0 });
      const idle = bav.clips.idle!;
      const entries = idle.frames[idle.index[0]!]!;
      expect(entries).toHaveLength(expected.paths.length);
      expected.paths.forEach((path, i) => {
        const entry = entries[i]!;
        const got = points(bav.path(entry.d));
        const want = points(path.d);
        expect(got.length).toBe(want.length);
        got.forEach((sub, s) => {
          expect(sub.length).toBe(want[s]!.length);
          sub.forEach((p, k) => {
            expect(Math.abs(p[0]! - want[s]![k]![0]!)).toBeLessThanOrEqual(1 / 32 + 1e-9);
            expect(Math.abs(p[1]! - want[s]![k]![1]!)).toBeLessThanOrEqual(1 / 32 + 1e-9);
          });
        });
        expect(entry.clip === 0).toBe(path.clip === undefined);
        expect(entry.opacity / 255).toBeCloseTo(path.opacity, 2);
      });
      expect(idle.count).toBe(Math.round(idle.duration * 30));
    },
    60000,
  );

  it('reads every clip and a still per accessory', async () => {
    const bav = (await loadBav('purple_heart', 'loops'))!;
    expect(Object.keys(bav.clips).sort()).toEqual(['idle', 'reaction', 'work']);
    const still = (await loadBav('purple_heart', 'still'))!;
    expect(still.stills.size).toBe(9);
    expect(stillOf(still, 'purple_heart', undefined)?.authored).toBe(true);
    expect(stillOf(still, 'purple_heart', 'crown')?.authored).toBe(false);
    expect(await loadBav('nobody', 'still')).toBeUndefined();
  });

  it('gives every grid frame of a clip a frame', async () => {
    const bav = (await loadBav('blue_beret', 'loops'))!;
    for (const clip of Object.values(bav.clips)) {
      expect(clip!.index).toHaveLength(clip!.count);
      for (const i of clip!.index) expect(clip!.frames[i]).toBeDefined();
    }
  });
});

describe('paint', () => {
  it('paints the body with a named colour, a hex, or the preset’s own', async () => {
    const bav = (await loadBav('purple_heart', 'still'))!;
    expect(bodyPaint(bav, {})).toBe(AVATAR_COLORS.orchid);
    expect(bodyPaint(bav, { color: 'pink' })).toBe('#fa70ab');
    expect(bodyPaint(bav, { bodyColor: '#ffd838' })).toBe('#ffd838');
    // A dark skin is lifted to the floor (L* 45) by Bloom's colour engine.
    const lifted = bodyPaint(bav, { bodyColor: '#101010' });
    expect(lifted).not.toBe('#101010');
    const body = paintSlots(bav, '#abcdef').find((p, i) => bav.slots[i]!.paint === 1);
    expect(body?.fill).toBe('#abcdef');
  });

  it('paints a gemie in its account’s colour (a colour preset key or a hex), over the character’s own', async () => {
    const bav = (await loadBav('purple_heart', 'still'))!;
    // `User.color` 'violet' is the preset's seed #7227c4, lifted to the skin floor: darker than the character's own swatch #a25bff.
    const violet = bodyPaint(bav, { accountColor: 'violet', color: 'pink', bodyColor: '#ffd838' });
    expect(violet).toBe(normalizeAvatarSkinColor('#7227c4'));
    expect(violet).not.toBe(AVATAR_COLORS.violet);
    expect(bodyPaint(bav, { accountColor: 'amber' })).toBe(normalizeAvatarSkinColor('#ffd400'));
    expect(bodyPaint(bav, { accountColor: '#f80' })).toBe(normalizeAvatarSkinColor('#ff8800'));
    // A colour that is no preset and no hex is no paint: the character's own applies.
    expect(bodyPaint(bav, { accountColor: 'no-such', color: 'pink' })).toBe('#fa70ab');
  });

  it('turns an eye’s ink light when it would not read on the body', async () => {
    const bav = (await loadBav('blue_beret', 'loops'))!;
    const eye = bav.slots.findIndex((s) => s.paint === 2);
    expect(eye).toBeGreaterThanOrEqual(0);
    const dark = paintSlots(bav, '#1a1a1a')[eye]!;
    expect(contrast(bav.slots[eye]!.fill, '#1a1a1a')).toBeLessThan(3);
    expect(dark.fill).toBe('#f6f7f2');
    expect(paintSlots(bav, '#ffcc38')[eye]!.fill).toBe(bav.slots[eye]!.fill);
  });
});
