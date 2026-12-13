// A picture's colour (`.imageSeed(_:)`): the seed Bloom's colour engine finds in an image (an avatar, a banner, a post's media), from which the
// whole theme is made as from any seed colour, so every colour of it combines. The engine is the one that solves a seed
// (`paint-engine/solve.ts`' `seedsFromImagePixels`, the Kotlin and Swift engines' for the same pixels), loaded with it. A picture's seed is
// kept by its address, in memory and in the page's storage, so a view drawn again, or the next visit, has it on its first frame.

import { appAddress } from './app-address';

type Solver = typeof import('./paint-engine/solve');

/** How many pixels across the picture is read: its colours, not its detail (the engines quantize to 128 colours). */
const SAMPLE = 64;
/** Where the page keeps the seeds it found: `{ [address]: "#rrggbb" }`, the last ones read. */
export const IMAGE_SEEDS_KEY = 'bloom.image-seeds';
const KEPT = 64;

const found = new Map<string, string>();
const reading = new Map<string, Promise<string | undefined>>();

try {
  const saved = globalThis.localStorage?.getItem(IMAGE_SEEDS_KEY);
  const kept = saved ? (JSON.parse(saved) as Record<string, unknown>) : {};
  for (const [address, seed] of Object.entries(kept))
    if (typeof seed === 'string' && /^#[0-9a-f]{6}$/.test(seed)) found.set(address, seed);
} catch {
  // No storage, or nothing readable in it: each picture is read again.
}

function keep(address: string, seed: string): void {
  found.delete(address);
  found.set(address, seed);
  while (found.size > KEPT) found.delete(found.keys().next().value as string);
  try {
    globalThis.localStorage?.setItem(IMAGE_SEEDS_KEY, JSON.stringify(Object.fromEntries(found)));
  } catch {
    // No storage: kept for this page only.
  }
}

/** The picture's opaque pixels (ARGB), read at {@link SAMPLE} across; none when it cannot be read (it failed, or its origin does not allow it). */
async function readPixels(address: string): Promise<number[] | undefined> {
  const hook = (
    globalThis as { __bloomImagePixels?: (address: string) => Promise<number[] | undefined> }
  ).__bloomImagePixels;
  if (hook) return hook(address);
  const document = globalThis.document;
  if (!document || typeof Image === 'undefined') return undefined;
  const picture = new Image();
  picture.crossOrigin = 'anonymous';
  picture.decoding = 'async';
  picture.src = address;
  await picture.decode();
  const scale = Math.min(1, SAMPLE / Math.max(picture.naturalWidth, picture.naturalHeight, 1));
  const width = Math.max(1, Math.round(picture.naturalWidth * scale));
  const height = Math.max(1, Math.round(picture.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(picture, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height).data;
  const pixels: number[] = [];
  for (let i = 0; i + 3 < data.length; i += 4)
    if (data[i + 3] === 255)
      pixels.push(((255 << 24) | (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!) >>> 0);
  return pixels;
}

/** The seed already found for a picture, `#rrggbb`; none until it has been read. */
export function knownImageSeed(url: string): string | undefined {
  return found.get(appAddress(url));
}

/** The seed of the picture at `url`, `#rrggbb`, read once per address; none when the picture cannot be read or has no opaque pixel. */
export function imageSeed(url: string): Promise<string | undefined> {
  const address = appAddress(url);
  const known = found.get(address);
  if (known) return Promise.resolve(known);
  let read = reading.get(address);
  if (!read) {
    read = (async () => {
      try {
        const pixels = await readPixels(address);
        if (!pixels?.length) return undefined;
        const solver =
          (globalThis as { __bloomPaintSolver?: Solver }).__bloomPaintSolver ??
          (await import('./paint-engine/solve'));
        const seed = solver.seedHexFromImagePixels(pixels);
        keep(address, seed);
        return seed;
      } catch {
        return undefined;
      } finally {
        reading.delete(address);
      }
    })();
    reading.set(address, read);
  }
  return read;
}
