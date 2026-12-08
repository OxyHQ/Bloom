// The Test Explorer: each package's tests (`test("name") { … }` in `*.test.bloom` beside the code)
// by file, run with `bloom test` (all of a package, a file's, or one by its name), their results
// and failures at their lines, and the run's output.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const { discoverTests, parseRun, testFilter } = require('./tests-model');

function activate(state) {
  const controller = vscode.tests.createTestController('bloom', 'Bloom');
  state.context.subscriptions.push(controller);

  /** A file's item, its tests as children (found again from its text). */
  const fileItem = (root, file, text) => {
    const uri = vscode.Uri.file(file);
    const id = uri.toString();
    const packageItem = controller.items.get(root) ?? packageNode(root);
    let item = packageItem.children.get(id);
    if (!item) {
      item = controller.createTestItem(id, path.relative(root, file), uri);
      packageItem.children.add(item);
    }
    const tests = discoverTests(text ?? fs.readFileSync(file, 'utf8'));
    item.children.replace(
      tests.map((t) => {
        const test = controller.createTestItem(`${id}#${t.name}`, t.name, uri);
        test.range = new vscode.Range(t.line, 0, t.line, 0);
        return test;
      }),
    );
    if (tests.length === 0) packageItem.children.delete(id);
    return item;
  };

  const packageNode = (root) => {
    const item = controller.createTestItem(root, path.basename(root), vscode.Uri.file(root));
    controller.items.add(item);
    return item;
  };

  const discover = () => {
    for (const root of state.packages()) {
      const files = [];
      const walk = (dir) => {
        let entries = [];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (
            /\.test(\.(web|native|android|ios))?\.bloom$/.test(entry.name) ||
            dir.includes(`${path.sep}Tests${path.sep}`)
          )
            files.push(full);
        }
      };
      walk(root);
      for (const file of files) if (file.endsWith('.bloom')) fileItem(root, file);
    }
  };
  controller.resolveHandler = async (item) => {
    if (!item) discover();
  };
  controller.refreshHandler = async () => discover();

  /** The tests under `item` (itself when it is one). */
  const leaves = (item, out = []) => {
    if (item.children.size === 0) out.push(item);
    else
      item.children.forEach((child) => {
        leaves(child, out);
      });
    return out;
  };

  const runHandler = async (request, token) => {
    const run = controller.createTestRun(request);
    // Each package once: all of it, or one test by its name when that is all that is asked.
    const asked = request.include ?? [];
    const byPackage = new Map();
    const add = (item) => {
      let top = item;
      while (top.parent) top = top.parent;
      const list = byPackage.get(top.id) ?? [];
      list.push(...leaves(item));
      byPackage.set(top.id, list);
    };
    if (asked.length) asked.forEach(add);
    else controller.items.forEach(add);
    for (const [root, tests] of byPackage) {
      if (token.isCancellationRequested) break;
      const excluded = new Set((request.exclude ?? []).flatMap((e) => leaves(e)).map((t) => t.id));
      const wanted = tests.filter((t) => !excluded.has(t.id));
      for (const test of wanted) run.started(test);
      const filter = wanted.length === 1 ? [testFilter(wanted[0].label)] : [];
      const { command, args } = state.command(['test', ...filter]);
      run.appendOutput(`$ ${command} ${args.join(' ')}  (in ${root})\r\n`);
      const output = await new Promise((resolve) => {
        let text = '';
        const child = spawn(command, args, { cwd: root });
        token.onCancellationRequested(() => child.kill());
        const take = (chunk) => {
          text += chunk;
          run.appendOutput(String(chunk).replace(/\r?\n/g, '\r\n'));
        };
        child.stdout.on('data', take);
        child.stderr.on('data', take);
        child.on('close', (code) => resolve({ text, code }));
        child.on('error', (error) => resolve({ text: `${text}\n${error.message}`, code: 1 }));
      });
      const result = parseRun(output.text);
      for (const test of wanted) {
        const message = result.failed.get(test.label);
        const duration = result.durations.get(test.label);
        if (message !== undefined) {
          const failure = new vscode.TestMessage(message || 'failed');
          if (test.uri && test.range) failure.location = new vscode.Location(test.uri, test.range);
          run.failed(test, failure, duration);
        } else if (result.checkFailed || (output.code !== 0 && result.pass + result.fail === 0)) {
          // The package did not check (or Bun did not start): no test ran.
          run.errored(
            test,
            new vscode.TestMessage('the package did not check: see the test output'),
          );
        } else run.passed(test, duration);
      }
    }
    run.end();
  };
  controller.createRunProfile('Run', vscode.TestRunProfileKind.Run, runHandler, true);

  const watcher = vscode.workspace.createFileSystemWatcher('**/*.bloom');
  const changed = (uri) => {
    const root = state.packages().find((r) => uri.fsPath.startsWith(r + path.sep));
    if (!root) return;
    if (/\.test(\.\w+)?\.bloom$/.test(uri.fsPath)) {
      try {
        fileItem(root, uri.fsPath);
      } catch {
        // Removed.
      }
    }
  };
  state.context.subscriptions.push(
    watcher,
    watcher.onDidCreate(changed),
    watcher.onDidChange(changed),
    watcher.onDidDelete((uri) => {
      controller.items.forEach((p) => {
        p.children.delete(uri.toString());
      });
    }),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      const root = state.packages().find((r) => document.uri.fsPath.startsWith(r + path.sep));
      if (root && /\.test(\.\w+)?\.bloom$/.test(document.uri.fsPath))
        fileItem(root, document.uri.fsPath, document.getText());
    }),
  );
  discover();
}

module.exports = { activate };
