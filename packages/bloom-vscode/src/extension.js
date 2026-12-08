// The Bloom extension's language client: runs `bloomc lsp` or `bloom lsp` (the
// workspace's own compiler when it has one, see ./bloomc-path) and speaks the LSP messages
// it serves: incremental sync, diagnostics, hover, go-to-definition,
// references, rename, signature help, code actions, completion and formatting. Written against VS Code's API
// directly, with no client library: the server's surface is small and the
// extension has no build step.
const { spawn } = require('node:child_process');
const vscode = require('vscode');

const { candidates, resolveBloomc } = require('./bloomc-path');
const { Connection } = require('./connection');
const protocol = require('./protocol');

const LANGUAGE = 'bloom';

const toRange = (range) => protocol.toRange(vscode, range);
const { fromPosition } = protocol;
const toLocation = (location) => protocol.toLocation(vscode, location);

let connection;

/** Starts `command args`: the child once it runs, or the error that kept it from starting. */
function start({ command, args }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });
    child.once('error', reject);
    child.once('spawn', () => {
      child.off('error', reject);
      resolve(child);
    });
  });
}

async function activate(context) {
  const bloomc = resolveBloomc({
    setting: vscode.workspace.getConfiguration('bloom').get('bloomcPath'),
    folders: (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
    // A workspace's own binaries run only once it is trusted.
    trusted: vscode.workspace.isTrusted,
  });
  // `bloomc`, then `bloom`, from the PATH: the first that exists serves.
  let child;
  let failure;
  for (const candidate of candidates(bloomc)) {
    try {
      child = await start(candidate);
      break;
    } catch (error) {
      // A missing command is ENOENT, or EACCES when a PATH directory is unreadable.
      failure = `${candidate.command} lsp (${error.message})`;
    }
  }
  if (!child) {
    vscode.window.showWarningMessage(
      `Bloom: could not start ${failure}. Install @oxy.so/bloom-language-compiler in the workspace, or set bloom.bloomcPath to bloom or bloomc.`,
    );
    return;
  }
  const diagnostics = vscode.languages.createDiagnosticCollection(LANGUAGE);
  context.subscriptions.push(diagnostics);
  child.on('error', (error) => {
    vscode.window.showWarningMessage(`Bloom: the language server failed (${error.message}).`);
  });

  connection = new Connection(child, (method, params) => {
    if (method !== 'textDocument/publishDiagnostics') return;
    diagnostics.set(
      vscode.Uri.parse(params.uri),
      params.diagnostics.map((d) => {
        const diagnostic = new vscode.Diagnostic(
          toRange(d.range),
          d.message,
          d.severity === 1 ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
        );
        diagnostic.code = d.code;
        diagnostic.source = d.source;
        return diagnostic;
      }),
    );
  });
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.toString() ?? null;
  await connection.request('initialize', {
    processId: process.pid,
    rootUri: root,
    capabilities: {},
  });
  connection.notify('initialized', {});

  const isBloom = (document) => document.languageId === LANGUAGE;
  const at = (document, position) => ({
    textDocument: { uri: document.uri.toString() },
    position: fromPosition(position),
  });
  const open = (document) => {
    if (!isBloom(document)) return;
    connection.notify('textDocument/didOpen', {
      textDocument: {
        uri: document.uri.toString(),
        languageId: LANGUAGE,
        version: document.version,
        text: document.getText(),
      },
    });
  };
  vscode.workspace.textDocuments.forEach(open);
  // The TS declarations and other modules a .bloom file imports.
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{ts,tsx,bloom,json}');
  const changed = (uri, type) =>
    connection.notify('workspace/didChangeWatchedFiles', {
      changes: [{ uri: uri.toString(), type }],
    });
  context.subscriptions.push(
    watcher,
    watcher.onDidChange((uri) => changed(uri, 2)),
    watcher.onDidCreate((uri) => changed(uri, 1)),
    watcher.onDidDelete((uri) => changed(uri, 3)),
    vscode.workspace.onDidOpenTextDocument(open),
    vscode.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      if (!isBloom(document) || contentChanges.length === 0) return;
      connection.notify('textDocument/didChange', {
        textDocument: { uri: document.uri.toString(), version: document.version },
        // Incremental: each change's range in the text before it, in order.
        contentChanges: contentChanges.map((change) => ({
          range: {
            start: fromPosition(change.range.start),
            end: fromPosition(change.range.end),
          },
          text: change.text,
        })),
      });
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (!isBloom(document)) return;
      connection.notify('textDocument/didSave', { textDocument: { uri: document.uri.toString() } });
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      if (!isBloom(document)) return;
      connection.notify('textDocument/didClose', {
        textDocument: { uri: document.uri.toString() },
      });
    }),
    vscode.languages.registerHoverProvider(LANGUAGE, {
      async provideHover(document, position) {
        const hover = await connection.request('textDocument/hover', at(document, position));
        if (!hover) return null;
        return new vscode.Hover(
          new vscode.MarkdownString(hover.contents.value),
          hover.range && toRange(hover.range),
        );
      },
    }),
    vscode.languages.registerDefinitionProvider(LANGUAGE, {
      async provideDefinition(document, position) {
        const location = await connection.request(
          'textDocument/definition',
          at(document, position),
        );
        if (!location) return null;
        return Array.isArray(location) ? location.map(toLocation) : toLocation(location);
      },
    }),
    vscode.languages.registerReferenceProvider(LANGUAGE, {
      async provideReferences(document, position, context) {
        const locations = await connection.request('textDocument/references', {
          ...at(document, position),
          context: { includeDeclaration: context.includeDeclaration },
        });
        return (locations ?? []).map(toLocation);
      },
    }),
    vscode.languages.registerCompletionItemProvider(
      LANGUAGE,
      {
        async provideCompletionItems(document, position) {
          const items = await connection.request('textDocument/completion', at(document, position));
          return (items ?? []).map((item) => protocol.toCompletionItem(vscode, item));
        },
      },
      '.',
      '"',
    ),
    vscode.languages.registerRenameProvider(LANGUAGE, {
      async provideRenameEdits(document, position, newName) {
        // The server's refusal (`two words` is not a name, a name declared outside the
        // package) is the editor's message.
        const edit = await connection.request('textDocument/rename', {
          ...at(document, position),
          newName,
        });
        return protocol.toWorkspaceEdit(vscode, edit);
      },
    }),
    vscode.languages.registerSignatureHelpProvider(
      LANGUAGE,
      {
        async provideSignatureHelp(document, position) {
          const help = await connection.request(
            'textDocument/signatureHelp',
            at(document, position),
          );
          return protocol.toSignatureHelp(vscode, help);
        },
      },
      '(',
      ',',
    ),
    vscode.languages.registerCodeActionsProvider(
      LANGUAGE,
      {
        async provideCodeActions(document, range, context) {
          const actions = await connection.request('textDocument/codeAction', {
            textDocument: { uri: document.uri.toString() },
            range: protocol.fromRange(range),
            context: { diagnostics: context.diagnostics.map(protocol.fromDiagnostic) },
          });
          return (actions ?? []).map((action) =>
            protocol.toCodeAction(vscode, action, context.diagnostics),
          );
        },
      },
      {
        providedCodeActionKinds: [
          vscode.CodeActionKind.QuickFix,
          vscode.CodeActionKind.RefactorExtract,
        ],
      },
    ),
    vscode.languages.registerDocumentFormattingEditProvider(LANGUAGE, {
      async provideDocumentFormattingEdits(document) {
        const edits = await connection.request('textDocument/formatting', {
          textDocument: { uri: document.uri.toString() },
          options: { tabSize: 2, insertSpaces: true },
        });
        return (edits ?? []).map((edit) =>
          vscode.TextEdit.replace(toRange(edit.range), edit.newText),
        );
      },
    }),
  );
}

async function deactivate() {
  if (!connection) return;
  await connection.request('shutdown').catch(() => {});
  connection.notify('exit');
}

module.exports = { activate, deactivate };
