// node --test test/: the extension activates against a stand-in for VS Code (test/fake-vscode.mjs)
// and registers every command its manifest lists and what the language server serves. With BLOOMC
// (a built `bloom`), the server is the real one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  const extension = require('../src/extension.js');
  const context = { subscriptions: [], extensionUri: { fsPath: '.' }, extensionPath: '.' };
  await extension.activate(context);
  t.after(() => extension.deactivate());
  for (const { command } of manifest.contributes.commands)
    assert.ok(vscode.registered.commands.has(command), `${command} is registered`);
  if (process.env.BLOOMC) {
    const kinds = new Set(vscode.registered.providers.map((p) => p.kind));
    for (const kind of ['hover', 'definition', 'completion', 'rename', 'codeActions', 'formatting'])
      assert.ok(kinds.has(kind), `${kind} is registered`);
  }
});
