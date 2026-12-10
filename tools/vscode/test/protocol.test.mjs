// node --test test/: the server's LSP values as the editor's (src/protocol.js), built with a
// stand-in for the `vscode` module.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import * as vscode from './fake-vscode.mjs';

const require = createRequire(import.meta.url);
const protocol = require('../src/protocol.js');

// A snippet's placeholder, `${1:id}` (spelled so no linter takes it for a template's).
const SNIPPET = ['p(id: $', '{1:id})'].join('');

const range = (line, from, to) => ({
  start: { line, character: from },
  end: { line, character: to },
});

test('a case with values is a snippet, and a name of another module brings its import', () => {
  const route = protocol.toCompletionItem(vscode, {
    label: 'p',
    kind: 20,
    detail: 'Route.p(id: String)',
    insertText: SNIPPET,
    insertTextFormat: 2,
  });
  assert.equal(route.kind, 19);
  assert.ok(route.insertText instanceof vscode.SnippetString);
  assert.equal(route.insertText.value, SNIPPET);

  const card = protocol.toCompletionItem(vscode, {
    label: 'PostCard',
    kind: 7,
    detail: 'import Cards',
    sortText: '~PostCard',
    additionalTextEdits: [{ range: range(2, 0, 0), newText: 'import Cards\n' }],
  });
  assert.equal(card.insertText, undefined, 'the label is inserted');
  assert.equal(card.sortText, '~PostCard');
  assert.deepEqual(card.additionalTextEdits, [
    { range: new vscode.Range(2, 0, 2, 0), newText: 'import Cards\n' },
  ]);

  const token = protocol.toCompletionItem(vscode, {
    label: 'headline',
    kind: 12,
    textEdit: { range: range(0, 22, 24), newText: 'headline' },
  });
  assert.equal(token.insertText, 'headline');
  assert.deepEqual(token.range, new vscode.Range(0, 22, 0, 24));
});

test('a workspace edit keeps every file, and a code action its diagnostics', () => {
  const edit = protocol.toWorkspaceEdit(vscode, {
    changes: { 'file:///a.bloom': [{ range: range(0, 0, 3), newText: 'Row' }] },
    documentChanges: [{ kind: 'create', uri: 'file:///locales/en.json' }],
  });
  assert.deepEqual(
    edit.edits.map((e) => e.uri ?? e.create),
    ['file:///a.bloom', 'file:///locales/en.json'],
  );

  const own = new vscode.Diagnostic(new vscode.Range(4, 2, 4, 9), 'margin', 1);
  own.code = 'B0508';
  const action = protocol.toCodeAction(
    vscode,
    {
      title: 'Use the stack’s spacing',
      kind: 'quickfix',
      isPreferred: true,
      diagnostics: [{ code: 'B0508', range: range(4, 2, 9) }],
      edit: { changes: { 'file:///a.bloom': [] } },
    },
    [own],
  );
  assert.equal(action.kind.value, 'quickfix');
  assert.deepEqual(action.diagnostics, [own]);
  assert.equal(action.isPreferred, true);
  assert.equal(
    protocol.toCodeAction(vscode, { title: 'x', kind: 'refactor.extract' }).kind.value,
    'refactor.extract',
  );
});

test('diagnostics keep their B code and severity both ways', () => {
  const diagnostic = protocol.toDiagnostic(vscode, {
    range: range(1, 0, 4),
    severity: 2,
    code: 'B0950',
    source: 'bloomc',
    message: 'old form',
    codeDescription: { href: 'https://github.com/OxyHQ/Bloom/blob/main/docs/x.mdx' },
  });
  assert.equal(diagnostic.severity, vscode.DiagnosticSeverity.Warning);
  assert.equal(diagnostic.code.value, 'B0950');
  assert.deepEqual(protocol.fromDiagnostic(diagnostic), {
    range: range(1, 0, 4),
    message: 'old form',
    code: 'B0950',
    source: 'bloomc',
    severity: 2,
  });
});

test('signature help names the parameter the cursor is at', () => {
  const help = protocol.toSignatureHelp(vscode, {
    signatures: [
      {
        label: 'total(_ a: Int, of b: Int) -> Int',
        parameters: [{ label: '_ a: Int' }, { label: 'of b: Int' }],
      },
    ],
    activeSignature: 0,
    activeParameter: 1,
  });
  assert.equal(help.activeParameter, 1);
  assert.deepEqual(
    help.signatures[0].parameters.map((p) => p.label),
    ['_ a: Int', 'of b: Int'],
  );
  assert.equal(protocol.toSignatureHelp(vscode, null), null);
});
