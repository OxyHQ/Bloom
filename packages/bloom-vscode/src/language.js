// The language client: runs `bloomc lsp` or `bloom lsp` (the workspace's own compiler when it
// has one, see ./bloomc-path) and speaks the LSP messages it serves: incremental sync,
// diagnostics, hover, go-to-definition, references, rename, signature help, code actions,
// completion, formatting, colours and inlay hints.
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
function spawnServer({ command, args }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'inherit'] });
    child.once('error', reject);
    child.once('spawn', () => {
      child.off('error', reject);
      resolve(child);
    });
  });
}

/** Starts the server and registers what it serves; `state.server` and `state.connection` are set once it runs. */
async function start(state) {
  const { context } = state;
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
      child = await spawnServer(candidate);
      state.server = candidate;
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
  state.output.appendLine(`Bloom: the language server is ${child.spawnargs.join(' ')}`);
  const diagnostics = vscode.languages.createDiagnosticCollection(LANGUAGE);
  context.subscriptions.push(diagnostics);
  child.on('error', (error) => {
    vscode.window.showWarningMessage(`Bloom: the language server failed (${error.message}).`);
  });

  connection = new Connection(child, (method, params) => {
    if (method === 'textDocument/publishDiagnostics') {
      diagnostics.set(
        vscode.Uri.parse(params.uri),
        params.diagnostics.map((d) => protocol.toDiagnostic(vscode, d)),
      );
      return;
    }
    state.handlers.get(method)?.(params);
  });
  state.connection = connection;
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.toString() ?? null;
  await connection.request('initialize', {
    processId: process.pid,
    rootUri: root,
    capabilities: {},
    initializationOptions: state.initializationOptions?.() ?? {},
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
          range: protocol.fromRange(change.range),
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
          protocol.toMarkdown(vscode, hover.contents),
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
    vscode.languages.registerColorProvider(LANGUAGE, {
      async provideDocumentColors(document) {
        const colours = await connection.request('textDocument/documentColor', {
          textDocument: { uri: document.uri.toString() },
        });
        return (colours ?? []).map(
          (c) =>
            new vscode.ColorInformation(
              toRange(c.range),
              new vscode.Color(c.color.red, c.color.green, c.color.blue, c.color.alpha),
            ),
        );
      },
      async provideColorPresentations(_, { range, document }) {
        // A role's colour is its theme's: the picker keeps the role as written.
        return [new vscode.ColorPresentation(document.getText(range))];
      },
    }),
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
  for (const listener of state.onStarted ?? []) listener(connection);
}

async function stop() {
  if (!connection) return;
  await connection.request('shutdown').catch(() => {});
  connection.notify('exit');
}

module.exports = { LANGUAGE, start, stop };
