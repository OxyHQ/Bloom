// The vector assets as files: `assets/avatar-vectors/` of this package (the extractor's output, `manifest.json`, one JSON
// per asset and its shared payloads under `blobs/`), read through a function the caller gives (the baker reads the disk).
// It replaces the kit's `vector-asset-imports.ts`, whose one module per asset a bundler resolved.
import { createVectorAssetLoader, type VectorAssetSources } from './vector-loader';
import { packedVectorAsset, type VectorBlob } from './vector-pack';
import type { VectorAssetLoader } from './vector-types';

/** `manifest.json`: each asset's kind, id, file and the payloads it refers to. */
export interface VectorAssetManifest {
  readonly files: readonly {
    readonly kind: 'shape' | 'eyes' | 'eyewear' | 'accessory' | 'template';
    readonly id: string;
    readonly file: string;
    readonly blobs: readonly string[];
  }[];
}

/** Reads a JSON file of the assets' folder by its path in it (`template-gus.json`, `blobs/<hash>.json`), parsed. */
export type VectorAssetRead = (path: string) => Promise<unknown>;

/**
 * The loader of every asset the manifest lists. The bot face is the bot body's asset (`eyes: bot` reads
 * `shape-bot_blob`), as the kit's import table has it.
 */
export function vectorAssetLoaderFromFiles(
  manifest: VectorAssetManifest,
  read: VectorAssetRead,
): VectorAssetLoader {
  const sources: Record<string, Record<string, unknown>> = {};
  const importers = new Map<string, ReturnType<typeof packedVectorAsset>>();
  for (const entry of manifest.files) {
    const importer = packedVectorAsset(
      async () => ({ default: (await read(entry.file)) as { data: string } }),
      Object.fromEntries(
        entry.blobs.map((hash) => [
          hash,
          async () => ({ default: (await read(`blobs/${hash}.json`)) as VectorBlob }),
        ]),
      ),
    );
    importers.set(`${entry.kind}:${entry.id}`, importer);
    (sources[entry.kind] ??= {})[entry.id] = importer;
  }
  const bot = importers.get('shape:bot_blob');
  if (bot) (sources.eyes ??= {}).bot = bot;
  return createVectorAssetLoader(sources as VectorAssetSources);
}
