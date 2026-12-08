// The Bloom extension: the language client (src/language.js runs `bloomc lsp` or `bloom lsp`,
// the workspace's own compiler when it has one, see ./bloomc-path) and the tools around it, each
// a module of its own: the dev server (src/devserver.js), the routes view (src/routes.js), the
// live preview (src/preview.js), the tests (src/tests.js), the new-file templates
// (src/templates.js), the platform the editor checks for (src/platform.js) and Convert to Bloom
// (src/convert.js). Written against VS Code's API directly, with no client library: the server's
// surface is small and the extension has no build step.
const vscode = require('vscode');

const cli = require('./cli');
const language = require('./language');

/** What the modules share: the extension's context, its output, the server and its command. */
function createState(context) {
  const output = vscode.window.createOutputChannel('Bloom');
  context.subscriptions.push(output);
  const state = {
    context,
    output,
    /** The compiler command the language server runs as (`{ command, args: [..., 'lsp'] }`), once it started. */
    server: undefined,
    /** The language server's connection, once it started. */
    connection: undefined,
    /** Handlers of the server's notifications, by method. */
    handlers: new Map(),
    /** `bloom <args…>` with the compiler that serves the language server. */
    command(args) {
      if (!state.server) throw new Error('the Bloom compiler is not running: see the Bloom output');
      return cli.cliCommand(state.server, args);
    },
    /** What the server is started with: the scheme its swatches show (the editor theme's). */
    initializationOptions() {
      const kind = vscode.window.activeColorTheme?.kind;
      return {
        colorScheme:
          kind === vscode.ColorThemeKind?.Dark || kind === vscode.ColorThemeKind?.HighContrast
            ? 'dark'
            : 'light',
      };
    },
    /** The workspace's packages (walked again at most every few seconds: many tools ask on each save). */
    packages() {
      const now = Date.now();
      if (!state.found || now - state.found.at > 5000) {
        const folders = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
        state.found = { at: now, roots: cli.packagesIn(folders) };
      }
      return state.found.roots;
    },
    /** The package of the active editor's file, else the workspace's only (or chosen) app. */
    async package({ apps = false } = {}) {
      const file = vscode.window.activeTextEditor?.document.uri;
      const own = file?.scheme === 'file' ? cli.packageRoot(file.fsPath) : undefined;
      if (own && (!apps || cli.isApp(own))) return own;
      const all = state.packages().filter((root) => !apps || cli.isApp(root));
      if (all.length <= 1) return all[0];
      return vscode.window.showQuickPick(all, { placeHolder: 'Which Bloom package?' });
    },
  };
  return state;
}

const FEATURES = [
  './format',
  './devserver',
  './routes',
  './preview',
  './translations',
  './templates',
  './tests',
  './platform',
  './convert',
];

async function activate(context) {
  const state = createState(context);
  // The Bloom views show in a workspace with a package.
  vscode.commands.executeCommand('setContext', 'bloom.hasPackage', state.packages().length > 0);
  // The tools that do not need the language server are there even when it cannot start.
  for (const feature of FEATURES) require(feature).activate(state);
  await language.start(state);
  module.exports.state = state;
}

async function deactivate() {
  await module.exports.state?.dispose?.();
  await language.stop();
}

module.exports = { activate, deactivate };
