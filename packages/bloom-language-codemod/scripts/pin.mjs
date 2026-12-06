#!/usr/bin/env node
// Writes `bloomPin` into package.json: the language this codemod is released with (its version and
// the digest of its spec). The CLI refuses an app whose installed language differs (cli.ts, checkPin),
// and the test fails when this is stale. `node scripts/pin.mjs --check` only checks.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const language = join(root, '..', 'bloom-language');
const { version } = JSON.parse(readFileSync(join(language, 'package.json'), 'utf8'));
const spec = createHash('sha256').update(readFileSync(join(language, 'spec/language.json'))).digest('hex');
const file = join(root, 'package.json');
const pkg = JSON.parse(readFileSync(file, 'utf8'));
const pin = { language: version, spec };
if (process.argv.includes('--check')) {
  if (JSON.stringify(pkg.bloomPin) !== JSON.stringify(pin)) {
    console.error(`bloomPin is stale (language ${version}, spec ${spec.slice(0, 12)}): run \`node scripts/pin.mjs\``);
    process.exit(1);
  }
} else {
  pkg.bloomPin = pin;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`bloomPin: language ${version}, spec ${spec.slice(0, 12)}`);
}
