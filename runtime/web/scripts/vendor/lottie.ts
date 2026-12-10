// The Lottie player the DOM runtime loads lazily (`src/lottie.ts`): lottie-web's light SVG build as an ES module
// (`build/player/esm/lottie_light.min.js`), copied byte for byte from the devDependency this package pins into
// `src/vendor/lottie_light.min.js`, where the compiler embeds it (an app has no node_modules of Bloom's). The pinned
// version is the one `package.json` names; bump it there, `bun install`, then run this.
//
//   bun run vendor:lottie [--check]   (in runtime/web)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '../..');
const pinned = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')).devDependencies[
  'lottie-web'
];
const require = createRequire(join(web, 'package.json'));
const root = dirname(require.resolve('lottie-web/package.json'));
const installed = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (installed !== pinned) {
  console.error(
    `lottie-web ${installed} is installed, package.json pins ${pinned}: run bun install`,
  );
  process.exit(1);
}
const source = readFileSync(join(root, 'build/player/esm/lottie_light.min.js'));
const target = join(web, 'src/vendor/lottie_light.min.js');
let current: Buffer | null = null;
try {
  current = readFileSync(target);
} catch {}
if (process.argv.includes('--check')) {
  if (!current?.equals(source)) {
    console.error(
      `src/vendor/lottie_light.min.js is not lottie-web ${pinned}'s: run bun run vendor:lottie`,
    );
    process.exit(1);
  }
} else if (!current?.equals(source)) {
  writeFileSync(target, source);
  console.log(`src/vendor/lottie_light.min.js: lottie-web ${pinned}`);
}
