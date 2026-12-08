// The dev server: `Bloom: Start Dev Server` runs `bloom dev web` for the workspace's app, the
// status bar shows its address (a click opens its menu), its compile problems and the page's
// errors it forwards are in the Problems panel at their files, and `Bloom: Run on a Phone
// (BloomGO)` runs `bloom run go` in a terminal, which draws its QR code.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vscode = require('vscode');

const devlog = require('./devlog');

function activate(state) {
  const { context } = state;
  const problems = vscode.languages.createDiagnosticCollection('bloom dev');
  const pageErrors = vscode.languages.createDiagnosticCollection('bloom dev: page');
  const output = vscode.window.createOutputChannel('Bloom Dev Server');
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  item.command = 'bloom.dev.menu';
  const changed = new vscode.EventEmitter();
  context.subscriptions.push(problems, pageErrors, output, item, changed);

  /** The running server: its process, package, address, page root, live channel. */
  const dev = {
    child: undefined,
    root: undefined,
    url: undefined,
    base: undefined,
    request: undefined,
    problemCount: 0,
    onDidChange: changed.event,
  };
  state.dev = dev;

  const show = () => {
    if (!dev.child) {
      item.text = '$(play) Bloom dev';
      item.tooltip = 'Start bloom dev web for the app';
      item.backgroundColor = undefined;
    } else if (!dev.url) {
      item.text = '$(sync~spin) Bloom dev';
      item.tooltip = `Compiling ${dev.root}`;
    } else {
      const address = dev.url.replace(/^http:\/\//, '').replace(/\/$/, '');
      item.text =
        dev.problemCount > 0 ? `$(error) ${dev.problemCount} · ${address}` : `$(globe) ${address}`;
      item.tooltip = `bloom dev web: ${dev.url} (${dev.root}). Click for its menu.`;
      item.backgroundColor =
        dev.problemCount > 0 ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
    }
    item.show();
    changed.fire(dev);
  };

  /** The package's manifest: where a problem with no file of its own is shown. */
  const manifest = () =>
    ['bloom.json', 'Package.bloom']
      .map((name) => path.join(dev.root, name))
      .find((file) => fs.existsSync(file)) ?? path.join(dev.root, 'bloom.json');

  const setProblems = (list) => {
    problems.clear();
    const byFile = new Map();
    for (const d of devlog.problemDiagnostics(dev.base ?? dev.root, list, manifest())) {
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(
          d.range.start.line,
          d.range.start.character,
          d.range.end.line,
          d.range.end.character,
        ),
        d.message,
        vscode.DiagnosticSeverity.Error,
      );
      diagnostic.code = d.code;
      diagnostic.source = 'bloom dev';
      byFile.set(d.file, [...(byFile.get(d.file) ?? []), diagnostic]);
    }
    for (const [file, list] of byFile) problems.set(vscode.Uri.file(file), list);
    dev.problemCount = (list ?? []).length;
    show();
  };

  const addPageError = (kind, text) => {
    output.appendLine(`page ${kind}: ${text}`);
    const place = devlog.pageErrorPlace(dev.base ?? dev.root, text) ?? {
      file: manifest(),
      line: 0,
    };
    const uri = vscode.Uri.file(place.file);
    const first = text.split('\n')[0];
    const diagnostic = new vscode.Diagnostic(
      new vscode.Range(place.line, 0, place.line, 1000),
      `The page's ${kind}: ${first}`,
      kind === 'console.error'
        ? vscode.DiagnosticSeverity.Warning
        : vscode.DiagnosticSeverity.Error,
    );
    diagnostic.source = 'bloom dev: page';
    // The latest ones, a few per file: a loop of errors is one line in the panel, not hundreds.
    const kept = [...(pageErrors.get(uri) ?? [])].filter((d) => d.message !== diagnostic.message);
    pageErrors.set(uri, [...kept.slice(-4), diagnostic]);
  };

  /** Listens to the page's live channel; again after a second while the server runs. */
  const listen = () => {
    if (!dev.child || !dev.url) return;
    const events = new devlog.Events((event) => {
      if (event.type === 'hello' || event.type === 'error') setProblems(event.problems);
      if (event.type === 'update' || event.type === 'reload') {
        setProblems([]);
        // A save that compiled: the page starts again from it.
        if (event.type === 'reload') pageErrors.clear();
      }
      if (event.type === 'update' || event.type === 'reload' || event.type === 'hello')
        changed.fire(dev);
    });
    dev.request = http.get(new URL('/@dev/events', dev.url), (response) => {
      response.setEncoding('utf8');
      response.on('data', (chunk) => events.push(chunk));
      response.on('end', () => setTimeout(listen, 1000));
    });
    dev.request.on('error', () => setTimeout(listen, 1000));
  };

  const info = () =>
    new Promise((resolve) => {
      http
        .get(new URL('/@dev/info', dev.url), (response) => {
          let body = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => {
            body += chunk;
          });
          response.on('end', () => {
            try {
              resolve(JSON.parse(body));
            } catch {
              resolve({});
            }
          });
        })
        .on('error', () => resolve({}));
    });

  const stop = () => {
    dev.request?.destroy();
    dev.child?.kill();
    Object.assign(dev, { child: undefined, url: undefined, base: undefined, request: undefined });
    dev.problemCount = 0;
    problems.clear();
    pageErrors.clear();
    show();
  };

  /** Starts the server for the app (the active file's, else the workspace's), once. */
  const start = async () => {
    if (dev.child) return dev;
    const root = await state.package({ apps: true });
    if (!root) {
      vscode.window.showWarningMessage('Bloom: no app here (a bloom.json with app/ or "app").');
      return undefined;
    }
    const port = vscode.workspace.getConfiguration('bloom').get('dev.port');
    const args = ['dev', 'web', '--editor', 'vscode', ...(port ? ['--port', String(port)] : [])];
    const { command, args: full } = state.command(args);
    dev.root = root;
    output.appendLine(`$ ${command} ${full.join(' ')}  (in ${root})`);
    const child = spawn(command, full, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    dev.child = child;
    show();
    const errors = new devlog.PageErrors(addPageError);
    return new Promise((resolve) => {
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', async (chunk) => {
        output.append(chunk);
        const url = chunk.split('\n').map(devlog.pageAddress).find(Boolean);
        if (url && !dev.url) {
          dev.url = url;
          dev.base = (await info()).root ?? root;
          listen();
          show();
          resolve(dev);
        }
      });
      child.stderr.on('data', (chunk) => {
        output.append(chunk);
        errors.push(chunk);
      });
      child.on('exit', (code) => {
        output.appendLine(`bloom dev web exited (${code ?? 'stopped'})`);
        if (dev.child === child) {
          if (!dev.url) {
            output.show(true);
            vscode.window.showWarningMessage(
              'Bloom: bloom dev web stopped before serving: see the Bloom Dev Server output.',
            );
          }
          stop();
        }
        resolve(undefined);
      });
      child.on('error', (error) => {
        output.appendLine(`bloom dev web: ${error.message}`);
      });
    });
  };
  dev.start = start;
  dev.stop = stop;

  const open = async (route = '/') => {
    const running = dev.url ? dev : await start();
    if (running?.url) vscode.env.openExternal(vscode.Uri.parse(new URL(route, running.url).href));
  };
  dev.open = open;

  context.subscriptions.push(
    { dispose: stop },
    vscode.commands.registerCommand('bloom.dev.start', start),
    vscode.commands.registerCommand('bloom.dev.stop', stop),
    vscode.commands.registerCommand('bloom.dev.open', () => open()),
    vscode.commands.registerCommand('bloom.dev.menu', async () => {
      if (!dev.child) return start();
      const choices = [
        { label: '$(globe) Open the page in the browser', run: () => open() },
        {
          label: '$(preview) Open the live preview',
          run: () => vscode.commands.executeCommand('bloom.preview.open'),
        },
        { label: '$(output) Show the dev server output', run: () => output.show() },
        {
          label: '$(device-mobile) Run on a phone (BloomGO QR)',
          run: () => vscode.commands.executeCommand('bloom.go.start'),
        },
        { label: '$(debug-stop) Stop the dev server', run: stop },
      ];
      const picked = await vscode.window.showQuickPick(choices, { placeHolder: dev.url });
      picked?.run();
    }),
    vscode.commands.registerCommand('bloom.go.start', async () => {
      const root = await state.package({ apps: true });
      if (!root) return;
      const { command, args } = state.command(['run', 'go']);
      // `bloom run go` is there only in a compiler that has BloomGO.
      const usage = await new Promise((resolve) =>
        execFile(command, args.slice(0, -2).concat(['help']), (_, stdout, stderr) =>
          resolve(`${stdout}${stderr}`),
        ),
      );
      if (!usage.includes('run go')) {
        vscode.window.showWarningMessage('Bloom: this compiler has no `bloom run go` (BloomGO).');
        return;
      }
      // A terminal draws the QR code and takes its keys (`r` rebuild, `q` quit).
      const terminal = vscode.window.createTerminal({
        name: 'BloomGO',
        cwd: root,
        shellPath: command,
        shellArgs: args,
      });
      terminal.show();
    }),
  );
  show();
}

module.exports = { activate };
