import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * `vector-pack` decodes the catalog's payloads; only the lazy catalog modules (`catalog/<kind>-<id>`)
 * need it at runtime. The loader once imported a constant from it, which put the whole decoder in
 * the web startup of every app that shows an avatar. Everything else may import its types only.
 */
const SRC = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.stories\./.test(entry.name) ? [path] : [];
  });
}

it('is linked at runtime only by the lazy catalog modules', () => {
  const runtimeImporters = sources(SRC)
    .filter((file) => {
      const text = readFileSync(file, 'utf8');
      return [
        ...text.matchAll(/^(import|export)\s+(type\s+)?[^;]*?from\s+['"]([^'"]+)['"]/gm),
      ].some((match) => !match[2] && /(^|\/)vector-pack$/.test(match[3]!));
    })
    .map((file) => relative(SRC, file));
  const outsideCatalog = runtimeImporters.filter(
    (file) => !file.startsWith('agent-avatar/catalog/'),
  );
  expect(outsideCatalog).toEqual([]);
  // The scan sees the catalog modules, so it would see any other importer.
  expect(runtimeImporters.length).toBeGreaterThan(60);
});
