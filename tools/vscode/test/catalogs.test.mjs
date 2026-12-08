// node --test test/: a package's catalogs, their keys where they are written, and what a locale
// misses (src/catalogs.js).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { catalogFiles, catalogKeys, compareCatalogs } = require('../src/catalogs.js');

const EN =
  '{\n  // The home screen.\n  "home": { "title": "Home", "count_one": "{{count}} post", "count_other": "{{count}} posts" },\n  "settings": { "title": "Settings" }\n}\n';
const ES =
  '{\n  "home": { "title": "Inicio", "count_one": "1", "count_other": "n" },\n  "old": "Viejo"\n}\n';

test('keys are flat, plurals one key, each with where it is written', () => {
  const keys = catalogKeys(EN);
  assert.deepEqual([...keys.keys()], ['home.title', 'home.count', 'settings.title']);
  assert.equal(EN.slice(keys.get('settings.title'), keys.get('settings.title') + 7), '"title"');
  assert.deepEqual([...catalogKeys('not json').keys()], []);
});

test('a locale’s missing and extra keys, and the base key each locale misses', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bloom-vscode-catalogs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'locales'));
  writeFileSync(join(root, 'locales', 'es.json'), ES);
  writeFileSync(join(root, 'locales', 'en.json'), EN);
  const files = catalogFiles(root);
  assert.deepEqual(
    files.map((f) => f.locale),
    ['en', 'es'],
  );
  const read = files.map((f, i) => ({ ...f, keys: catalogKeys([EN, ES][i]) }));
  const { base, others } = compareCatalogs(read);
  assert.deepEqual(others[0].missing, ['settings.title']);
  assert.deepEqual(
    others[0].extra.map(([k]) => k),
    ['old'],
  );
  assert.deepEqual(
    base.map(([k, , locales]) => [k, locales]),
    [['settings.title', ['es']]],
  );
});
