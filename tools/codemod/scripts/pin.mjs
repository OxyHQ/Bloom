#!/usr/bin/env node
// Writes `bloomPin` into package.json: the languages this codemod writes for, each by version and the
// digest of its spec.
//
//   - `language`/`spec`: the vocabulary the codemod carries (`language/`, the TypeScript language's last);
//   - `legacy`: the released languages before the toolbar rename (2.14.0 and 2.15.0, which the released
//     compilers 1.22.0/1.23.0 and kits 24.4.0/24.5.0 build with), written for by turning the names
//     round (vocabulary.ts).
//
// The CLI refuses an app whose installed language is neither (cli.ts, checkPin), and the test fails
// when this is stale. `node scripts/pin.mjs --check` only checks.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEGACY = [
  { language: '2.14.0', spec: '6c962ba5625f4b0212b959b865ad00e6b65f00a4a94f3c7eeee7c5e97a081c5f' },
  { language: '2.15.0', spec: '66ad02d8d25c17f39cb5fb98ecac91f49011ca437a8967eec46900f9f0b186fd' },
];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = createHash('sha256')
  .update(readFileSync(join(root, 'language/spec/language.json')))
  .digest('hex');
const file = join(root, 'package.json');
const pkg = JSON.parse(readFileSync(file, 'utf8'));
// The vocabulary the codemod carries (`language/`) is the TypeScript language's last one.
const pin = { language: pkg.bloomPin.language, spec, legacy: LEGACY };
if (process.argv.includes('--check')) {
  if (JSON.stringify(pkg.bloomPin) !== JSON.stringify(pin)) {
    console.error(
      `bloomPin is stale (language ${pin.language}, spec ${spec.slice(0, 12)}): run \`node scripts/pin.mjs\``,
    );
    process.exit(1);
  }
} else {
  pkg.bloomPin = pin;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(
    `bloomPin: language ${pin.language}, spec ${spec.slice(0, 12)}; legacy ${LEGACY.map((l) => l.language).join(', ')}`,
  );
}
