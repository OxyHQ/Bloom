// The live preview (`Bloom: Open Preview`): a panel beside the editor that frames the dev page
// (`bloom dev web`, started if it is not running) as a phone, a tablet or a desktop window, in
// light or dark and a locale of the package. It follows the active file: a route's file shows its
// screen, another file one of its views by itself (one that needs no value). A save hot-reloads it
// (the dev server swaps the views in place). Alt+click (or Inspect and a click) in the preview
// opens the line that drew the node; the cursor in a `.bloom` file outlines what its line drew.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const { previewHtml } = require('./preview-html');
const { previewTarget } = require('./preview-model');

function activate(state) {
  let panel;
  let follow = true;
  let routes = [];
  let shown;

  const locales = () => {
    for (const dir of [path.join('Resources', 'Localizable'), 'locales']) {
      try {
        return fs
          .readdirSync(path.join(state.dev.root, dir))
          .filter((f) => f.endsWith('.json'))
          .map((f) => f.slice(0, -5));
      } catch {
        // Not this layout.
      }
    }
    return [];
  };

  const loadRoutes = async () => {
    const answer = await state.connection
      ?.request('bloom/routes', { uri: vscode.Uri.file(state.dev.root).toString() })
      .catch(() => null);
    routes = (answer?.routes ?? []).map((r) => ({ ...r, file: vscode.Uri.parse(r.uri).fsPath }));
  };

  /** Shows the active file's screen or view, when it has one. */
  const showActive = async (editor = vscode.window.activeTextEditor) => {
    if (!panel || !follow || !state.dev?.url || editor?.document.languageId !== 'bloom') return;
    const file = editor.document.uri.fsPath;
    if (!state.dev.base || !file.startsWith(state.dev.root)) return;
    const target = previewTarget(file, editor.document.getText(), state.dev.base, routes);
    const key = JSON.stringify(target);
    if (!target || key === shown) return;
    shown = key;
    if (target.route)
      panel.webview.postMessage({ type: 'load', url: new URL(target.route, state.dev.url).href });
    else panel.webview.postMessage({ type: 'mount', module: target.module, view: target.view });
  };

  const highlight = (editor) => {
    if (!panel || !state.dev?.base || editor?.document.languageId !== 'bloom') return;
    const file = path
      .relative(state.dev.base, editor.document.uri.fsPath)
      .split(path.sep)
      .join('/');
    if (file.startsWith('..')) return;
    panel.webview.postMessage({ type: 'highlight', file, line: editor.selection.active.line + 1 });
  };

  const open = async (route) => {
    const dev = state.dev?.url ? state.dev : await state.dev?.start();
    if (!dev?.url) return;
    const origin = new URL(dev.url).origin;
    const url = new URL(typeof route === 'string' ? route : '/', dev.url).href;
    if (!panel) {
      panel = vscode.window.createWebviewPanel(
        'bloom.preview',
        'Bloom Preview',
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
        },
      );
      panel.iconPath = vscode.Uri.file(
        path.join(state.context.extensionPath, 'images', 'icon.png'),
      );
      panel.webview.html = previewHtml({
        origin,
        nonce: crypto.randomBytes(16).toString('base64'),
        cspSource: panel.webview.cspSource,
        url,
      });
      panel.webview.onDidReceiveMessage(async (message) => {
        if (message.type === 'reveal') {
          const document = await vscode.workspace.openTextDocument(vscode.Uri.file(message.file));
          const at = new vscode.Position(
            Math.max(0, message.line - 1),
            Math.max(0, message.column - 1),
          );
          await vscode.window.showTextDocument(document, {
            viewColumn: vscode.ViewColumn.One,
            selection: new vscode.Range(at, at),
          });
        } else if (message.type === 'follow') {
          follow = message.follow;
          shown = undefined;
          if (follow) showActive();
        } else if (message.type === 'browser') {
          state.dev.open(message.route || '/');
        } else if (message.type === 'ready') {
          panel.webview.postMessage({ type: 'locales', locales: locales() });
        }
      });
      panel.onDidDispose(() => {
        panel = undefined;
        shown = undefined;
      });
      await loadRoutes();
      panel.webview.postMessage({ type: 'locales', locales: locales() });
    } else {
      panel.reveal(vscode.ViewColumn.Beside, true);
      panel.webview.postMessage({ type: 'load', url });
    }
    if (typeof route === 'string') {
      shown = undefined;
      follow = false;
    } else {
      showActive();
    }
  };

  let timer;
  state.context.subscriptions.push(
    vscode.commands.registerCommand('bloom.preview.open', open),
    vscode.window.onDidChangeActiveTextEditor((editor) => showActive(editor)),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
      clearTimeout(timer);
      timer = setTimeout(() => highlight(textEditor), 120);
    }),
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      // A new route file, or a view that became drawable.
      if (document.languageId !== 'bloom' || !panel) return;
      await loadRoutes();
      shown = undefined;
      showActive();
    }),
    { dispose: () => panel?.dispose() },
  );
}

module.exports = { activate };
