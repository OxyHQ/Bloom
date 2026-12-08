// A character the baked files do not hold (built from its parts, or in a mood) is drawn live: the engine makes its
// still at once and each loop frame the first time it is played, and the DOM's catalogue lists every asset it reads.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { drawsLive, liveKey } from '../agent-avatar-live';
import { liveLoops, liveStill } from '../agent-avatar-engine/live';
import {
  type VectorAssetManifest,
  vectorAssetLoaderFromFiles,
} from '../agent-avatar-engine/vector-asset-files';
import { CATALOG_FILES, CATALOG_MANIFEST } from '../agent-avatar-catalog/index.generated';

const assets = join(resolve(__dirname, '../..'), '../assets/avatar-vectors');
const manifest = JSON.parse(
  readFileSync(join(assets, 'manifest.json'), 'utf8'),
) as VectorAssetManifest;
const loader = () =>
  vectorAssetLoaderFromFiles(manifest, async (path) =>
    JSON.parse(readFileSync(join(assets, path), 'utf8')),
  );
/** The look of a gemie nothing is known about (Gemies' `readAgentCharacter(null, null)`). */
const UNKNOWN = { shape: 'rounded_cube', eyes: 'oval', eyewear: 'none', accessory: 'none' };

describe('a live character', () => {
  it('is any look built from parts, or any character in a mood; an exact preset is its baked file', () => {
    expect(drawsLive({ preset: 'gus' }, undefined)).toBe(false);
    expect(drawsLive({ preset: 'gus', accessory: 'bow' }, undefined)).toBe(false);
    expect(drawsLive({ preset: 'gus' }, 'sad')).toBe(true);
    expect(drawsLive(UNKNOWN, undefined)).toBe(true);
    expect(drawsLive({ preset: 'gus', eyes: 'dots' }, undefined)).toBe(true);
  });

  it('is cached by its look and mood, never its paint', () => {
    expect(liveKey({ ...UNKNOWN, accountColor: 'gray' }, undefined)).toBe(
      liveKey(UNKNOWN, undefined),
    );
    expect(liveKey(UNKNOWN, 'sad')).not.toBe(liveKey(UNKNOWN, undefined));
  });

  it('lists every asset and payload of the catalogue as a module', () => {
    expect(CATALOG_MANIFEST.files).toHaveLength(manifest.files.length);
    for (const entry of manifest.files) {
      expect(CATALOG_FILES[entry.file]).toBeDefined();
      for (const hash of entry.blobs) expect(CATALOG_FILES[`blobs/${hash}.json`]).toBeDefined();
    }
  });

  it('draws its still at once, its body painted by the host', async () => {
    const still = await liveStill(UNKNOWN, loader());
    expect(still.entries.length).toBeGreaterThan(0);
    expect(still.pack.slots.some((slot) => slot.paint === 1)).toBe(true);
    for (const entry of still.entries) expect(still.pack.texts[entry.d - 1]).toMatch(/^M/);
  }, 60_000);

  it('sad, starts with the head shake and keeps each frame it made', async () => {
    const loops = await liveLoops(UNKNOWN, loader(), 'sad');
    expect(loops.clips.decline?.count).toBe(42);
    const shake = loops.frame('decline', 10);
    expect(loops.frame('decline', 10)).toBe(shake);
    // The shake turns the head: its outline is not the settled pose's.
    const settled = loops.frame('idle', 10);
    expect(shake.map((e) => loops.pack.texts[e.d - 1]).join('')).not.toBe(
      settled.map((e) => loops.pack.texts[e.d - 1]).join(''),
    );
    expect((await liveLoops(UNKNOWN, loader())).clips.decline).toBeUndefined();
  }, 120_000);
});
