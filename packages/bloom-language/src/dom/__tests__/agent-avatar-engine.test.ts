// The avatar engine the runtime owns (`agent-avatar-engine/`, ported from the kit's renderer): it draws the presets exactly as
// the committed baked files have them, and it reads nothing outside this package.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { BAKED_PRESETS, bakeAgentAvatarStill } from '../agent-avatar-engine/bake';
import {
  type VectorAssetManifest,
  vectorAssetLoaderFromFiles,
} from '../agent-avatar-engine/vector-asset-files';

const pkg = resolve(__dirname, '../../..');
const assets = join(pkg, 'assets/avatar-vectors');
const kotlinFrames = join(pkg, '../bloom-language-compiler/crates/native/runtime/avatars');
const domFrames = join(pkg, 'src/dom/agent-avatars');
const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(readFileSync(join(assets, path), 'utf8'));
const loader = () =>
  vectorAssetLoaderFromFiles(
    JSON.parse(readFileSync(join(assets, 'manifest.json'), 'utf8')) as VectorAssetManifest,
    readJson,
  );
const committed = (file: string) => new Uint8Array(readFileSync(join(kotlinFrames, file)));
/** A DOM chunk's bytes: its base64 string, inflated. */
const domChunk = (file: string) => {
  const source = readFileSync(join(domFrames, file), 'utf8');
  const base64 = /export default '([^']*)'/.exec(source)![1]!;
  return new Uint8Array(inflateRawSync(Buffer.from(base64, 'base64')));
};

describe('the avatar engine', () => {
  it('bakes the presets the committed files hold', () => {
    const baked = readdirSync(kotlinFrames)
      .filter((f) => f.endsWith('.still.bav'))
      .map((f) => f.replace('.still.bav', ''))
      .sort();
    expect([...BAKED_PRESETS].sort()).toEqual(baked);
  });

  // In-process the engine runs about ten times slower than under bun or plain Node (jest's sandbox makes every read
  // of a global such as `Math` slow), so one preset is drawn here; `agent_avatars_fresh` (the compiler's tests) runs the
  // baker's `--check` over every file.
  it('draws a preset at rest byte for byte as committed (gus, with each accessory)', async () => {
    const still = await bakeAgentAvatarStill('gus', loader());
    expect(Buffer.from(still).equals(Buffer.from(committed('gus.still.bav')))).toBe(true);
  }, 60_000);

  it.each([...BAKED_PRESETS])(
    'keeps the DOM chunks of %s the same bytes as the Kotlin files',
    (preset) => {
      for (const kind of ['still', 'loops'])
        expect(
          Buffer.from(domChunk(`${preset}-${kind}.generated.ts`)).equals(
            Buffer.from(committed(`${preset}.${kind}.bav`)),
          ),
        ).toBe(true);
    },
  );

  it('reads no source outside this package (the React kit least of all)', () => {
    const roots = [join(pkg, 'src/dom/agent-avatar-engine'), join(pkg, 'scripts/avatars')];
    for (const root of roots)
      for (const file of readdirSync(root).filter((f) => f.endsWith('.ts'))) {
        const source = readFileSync(join(root, file), 'utf8');
        for (const [, spec] of source.matchAll(/from '([^']+)'/g)) {
          if (!spec!.startsWith('.')) {
            expect(spec).toMatch(/^node:/);
            continue;
          }
          const target = resolve(dirname(join(root, file)), spec!);
          expect(target.startsWith(`${pkg}/`)).toBe(true);
        }
      }
  });
});
