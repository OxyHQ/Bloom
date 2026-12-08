// node --test test/: the `bloom` commands the extension runs and the packages it runs them in.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { cliCommand, isApp, packageRoot, packagesIn } = require('../src/cli.js');

test('a command runs with the language server’s compiler, its shim included', () => {
  assert.deepEqual(cliCommand({ command: '/x/bloom', args: ['lsp'] }, ['fmt']), {
    command: '/x/bloom',
    args: ['fmt'],
  });
  assert.deepEqual(
    cliCommand({ command: 'node', args: ['/m/js/bloomc.js', 'lsp'] }, ['dev', 'web']),
    { command: 'node', args: ['/m/js/bloomc.js', 'dev', 'web'] },
  );
});

test('packages are found from a file and in the workspace’s folders', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bloom-vscode-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, 'apps', 'Shop');
  const kit = join(root, 'packages', 'Kit');
  for (const dir of [
    join(app, 'app'),
    join(kit, 'Sources', 'Kit'),
    join(root, 'node_modules', 'x'),
  ])
    mkdirSync(dir, { recursive: true });
  writeFileSync(join(app, 'bloom.json'), '{ "name": "Shop", "app": { "id": "a.b" } }');
  writeFileSync(
    join(kit, 'Package.bloom'),
    'let package = Package(name: "Kit", targets: [.module("Kit")])',
  );
  writeFileSync(join(root, 'node_modules', 'x', 'bloom.json'), '{}');

  assert.equal(packageRoot(join(app, 'app', 'index.bloom')), app);
  assert.equal(packageRoot(join(kit, 'Sources', 'Kit', 'A.bloom')), kit);
  assert.equal(packageRoot(join(root, 'loose.bloom')), undefined);
  assert.deepEqual(packagesIn([root]), [app, kit]);
  assert.equal(isApp(app), true);
  assert.equal(isApp(kit), false);
});
