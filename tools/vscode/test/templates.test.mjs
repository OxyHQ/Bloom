// node --test test/: the new-file templates (src/templates-model.js): where each goes and, with
// BLOOMC (a built `bloom`), that an app made of them checks.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { componentTemplate, routeTemplate, screenTemplate } = require('../src/templates-model.js');

test('a route is its file of app/, its screen and its values', () => {
  const cases = [
    ['settings', 'app/settings.bloom', 'SettingsScreen', '/settings', []],
    ['/', 'app/index.bloom', 'HomeScreen', '/', []],
    ['p/[id]', 'app/p/[id].bloom', 'PScreen', '/p/:id', ['let id: String']],
    ['@[handle]', 'app/@[handle].bloom', 'HandleScreen', '/@:handle', ['let handle: String']],
    [
      'docs/[...rest]',
      'app/docs/[...rest].bloom',
      'DocsScreen',
      '/docs/*rest',
      ['let rest: [String]'],
    ],
    [
      'search/[[query]]',
      'app/search/[[query]].bloom',
      'SearchScreen',
      '/search/:query?',
      ['let query: String?'],
    ],
    ['(shop)/cart', 'app/(shop)/cart.bloom', 'CartScreen', '/cart', []],
  ];
  for (const [address, file, screen, shown, props] of cases) {
    const route = routeTemplate(address);
    assert.equal(route.file, file, address);
    assert.equal(route.screen, screen, address);
    assert.equal(route.address, shown, address);
    for (const prop of props) assert.ok(route.text.includes(prop), `${address}: ${prop}`);
  }
});

test('a component and a screen go into their module’s folder', () => {
  assert.equal(componentTemplate('post card').file, 'components/post-card/PostCard.bloom');
  assert.equal(componentTemplate('Avatar', 'Feed').file, 'components/feed/Avatar.bloom');
  assert.equal(screenTemplate('Settings').file, 'components/settings/SettingsScreen.bloom');
  assert.equal(screenTemplate('SettingsScreen', 'Account').screen, 'SettingsScreen');
});

test('an app made of the templates checks', {
  skip: !process.env.BLOOMC && 'BLOOMC is not set',
  timeout: 120_000,
}, (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bloom-vscode-templates-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, 'bloom.json'),
    '{ "name": "Shop", "app": { "id": "a.b", "platforms": { "web": true } } }\n',
  );
  const files = [
    routeTemplate('/'),
    routeTemplate('p/[id]'),
    routeTemplate('docs/[...rest]'),
    routeTemplate('search/[[query]]'),
    componentTemplate('PostCard'),
    screenTemplate('Account'),
  ];
  for (const { file, text } of files) {
    mkdirSync(join(root, dirname(file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const run = spawnSync(process.env.BLOOMC, ['check'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout + run.stderr, /\(0 errors, 0 warnings\)/);
});
