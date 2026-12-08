// node --test test/: the extension activates against a stand-in for VS Code (test/fake-vscode.mjs)
// and registers every command its manifest lists and what the language server serves. With BLOOMC
// (a built `bloom`), the server is the real one.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Module, { createRequire } from 'node:module';
import test from 'node:test';

import * as vscode from './fake-vscode.mjs';

const require = createRequire(import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));

test('activation registers every command and, with a compiler, the language features', async (t) => {
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    return request === 'vscode' ? 'vscode' : resolve.call(this, request, ...rest);
  };
  require.cache.vscode = { id: 'vscode', filename: 'vscode', loaded: true, exports: vscode };
  t.after(() => {
    Module._resolveFilename = resolve;
    delete require.cache.vscode;
  });
  if (process.env.BLOOMC) vscode.__settings.set('bloom.bloomcPath', process.env.BLOOMC);
  // A workspace with an app laid out as `bloom new` lays one out.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'bloom-vscode-activate-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'app', 'p'), { recursive: true });
  writeFileSync(join(root, 'bloom.json'), '{ "name": "Shop", "app": { "id": "a.b" } }\n');
  writeFileSync(
    join(root, 'app', 'index.bloom'),
    'struct HomeScreen: View {\n  var body: some View { Text("Home") }\n}\n',
  );
  writeFileSync(
    join(root, 'app', 'p', '[id].bloom'),
    'struct PScreen: View {\n  let id: String\n\n  var body: some View { Text(id) }\n}\n',
  );
  mkdirSync(join(root, 'lib', 'greeting'), { recursive: true });
  writeFileSync(
    join(root, 'lib', 'greeting', 'Greeting.bloom'),
    'public func greeting(name: String) -> String {\n  "Hello, \\(name)!"\n}\n',
  );
  writeFileSync(
    join(root, 'lib', 'greeting', 'Greeting.test.bloom'),
    'import Greeting\n\ntest("greets by name") {\n  #expect(greeting(name: "Ada") == "Hello, Ada!")\n}\n',
  );
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(root), name: 'Shop' }];
  const extension = require('../src/extension.js');
  const kept = new Map();
  const workspaceState = {
    get: (key) => kept.get(key),
    update: async (key, value) => kept.set(key, value),
  };
  const context = {
    subscriptions: [],
    extensionUri: { fsPath: '.' },
    extensionPath: '.',
    workspaceState,
  };
  await extension.activate(context);
  t.after(() => extension.deactivate());
  for (const { command } of manifest.contributes.commands)
    assert.ok(vscode.registered.commands.has(command), `${command} is registered`);
  if (process.env.BLOOMC) {
    const kinds = new Set(vscode.registered.providers.map((p) => p.kind));
    for (const kind of [
      'hover',
      'definition',
      'completion',
      'rename',
      'codeActions',
      'formatting',
      'color',
      'inlayHints',
    ])
      assert.ok(kinds.has(kind), `${kind} is registered`);
    // The routes view: one app, its routes at the top, each with its address and file.
    const routes = await vscode.registered.views.get('bloom.routes').getChildren();
    assert.deepEqual(
      routes.map((node) => [node.item.label, node.item.description]),
      [
        ['/', 'Route.home'],
        ['/p/:id', 'Route.p(id: String)'],
      ],
    );
    // The platform: chosen, kept, and sent to the server.
    await vscode.registered.commands.get('bloom.platform.choose')('android');
    assert.equal(kept.get('bloom.platform'), 'android');
    assert.ok(vscode.registered.statusBar.some((item) => item.text === '$(device-mobile) Android'));
    // The Test Explorer: the package, its test file, its test, run with bloom test.
    const [controller] = vscode.registered.testControllers;
    const shop = controller.items.get(root);
    const [file] = [...shop.children.map.values()];
    assert.equal(file.label, join('lib', 'greeting', 'Greeting.test.bloom'));
    const [greets] = [...file.children.map.values()];
    assert.deepEqual([greets.label, greets.range.start.line], ['greets by name', 2]);
    await controller.profiles[0].handler(
      {},
      { isCancellationRequested: false, onCancellationRequested() {} },
    );
    assert.equal(
      controller.lastRun.results.get(greets.id)?.kind,
      'passed',
      controller.lastRun.output,
    );
    assert.equal(
      decodeURIComponent(routes[1].route.uri),
      `file://${join(root, 'app', 'p', '[id].bloom')}`,
    );
  }
});
