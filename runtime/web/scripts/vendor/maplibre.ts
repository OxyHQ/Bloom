// The map engine the DOM runtime loads lazily (`src/map.ts`): maplibre-gl's ES module (`dist/maplibre-gl.mjs`), copied byte for byte
// from the devDependency this package pins into `src/vendor/maplibre-gl.min.js`, where the compiler embeds it (an app has no
// node_modules of Bloom's). Its tile worker (`dist/maplibre-gl-worker.mjs`) is a module maplibre-gl starts by URL beside its own,
// which a bundled chunk does not have: it is written as the text of a module (`src/vendor/maplibre-gl-worker.min.js`, its default
// export the worker's source, byte for byte), which `map.ts` hands maplibre-gl as a `blob:` URL. The pinned version is the one
// `package.json` names; bump it there, `bun install`, then run this.
//
//   bun run vendor:maplibre [--check]   (in runtime/web)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pinned = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')).devDependencies[
  'maplibre-gl'
];
const require = createRequire(join(web, 'package.json'));
const root = dirname(require.resolve('maplibre-gl/package.json'));
const installed = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (installed !== pinned) {
  console.error(
    `maplibre-gl ${installed} is installed, package.json pins ${pinned}: run bun install`,
  );
  process.exit(1);
}
const worker = readFileSync(join(root, 'dist/maplibre-gl-worker.mjs'), 'utf8');
const files: [string, Buffer][] = [
  ['src/vendor/maplibre-gl.min.js', readFileSync(join(root, 'dist/maplibre-gl.mjs'))],
  [
    'src/vendor/maplibre-gl-worker.min.js',
    Buffer.from(
      `// maplibre-gl ${pinned}'s dist/maplibre-gl-worker.mjs, byte for byte, as text (scripts/vendor/maplibre.ts).\nexport default ${JSON.stringify(worker)};\n`,
    ),
  ],
];
const check = process.argv.includes('--check');
let stale = false;
for (const [path, source] of files) {
  const target = join(web, path);
  let current: Buffer | null = null;
  try {
    current = readFileSync(target);
  } catch {}
  if (current?.equals(source)) continue;
  if (check) {
    console.error(`${path} is not maplibre-gl ${pinned}'s: run bun run vendor:maplibre`);
    stale = true;
  } else {
    writeFileSync(target, source);
    console.log(`${path}: maplibre-gl ${pinned}`);
  }
}
if (stale) process.exit(1);
