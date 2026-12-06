#!/usr/bin/env node
// Writes `bloomPin` into package.json: the languages this codemod writes for, each by version and the
// digest of its spec.
//
//   - `language`/`spec`: the language of this checkout (the vocabulary the codemod knows);
//   - `legacy`: the last released language before the toolbar rename (2.15.0, which the released
//     compiler 1.23.0 and kit 24.5.0 build with), written for by turning the names round (vocabulary.ts).
//
// The CLI refuses an app whose installed language is neither (cli.ts, checkPin), and the test fails
// when this is stale. `node scripts/pin.mjs --check` only checks.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LEGACY = {
  language: '2.15.0',
  spec: '66ad02d8d25c17f39cb5fb98ecac91f49011ca437a8967eec46900f9f0b186fd',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const language = join(root, '..', 'bloom-language');
const { version } = JSON.parse(readFileSync(join(language, 'package.json'), 'utf8'));
const spec = createHash('sha256').update(readFileSync(join(language, 'spec/language.json'))).digest('hex');
const file = join(root, 'package.json');
const pkg = JSON.parse(readFileSync(file, 'utf8'));
const pin = { language: version, spec, legacy: LEGACY };
if (process.argv.includes('--check')) {
  if (JSON.stringify(pkg.bloomPin) !== JSON.stringify(pin)) {
    console.error(`bloomPin is stale (language ${version}, spec ${spec.slice(0, 12)}): run \`node scripts/pin.mjs\``);
    process.exit(1);
  }
} else {
  pkg.bloomPin = pin;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`bloomPin: language ${version}, spec ${spec.slice(0, 12)}; legacy ${LEGACY.language}`);
}
