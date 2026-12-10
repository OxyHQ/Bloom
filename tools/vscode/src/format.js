// Formatting: a document is formatted by the language server (`bloom fmt`'s layout, on Format
// Document and, when `editor.formatOnSave` is on, on save: the extension is `.bloom`'s default
// formatter, package.json `configurationDefaults`), and `Bloom: Format Package` runs `bloom fmt`
// over every file of the package.
const { execFile } = require('node:child_process');
const vscode = require('vscode');

function activate(state) {
  state.context.subscriptions.push(
    vscode.commands.registerCommand('bloom.formatPackage', async () => {
      const root = await state.package();
      if (!root) {
        vscode.window.showWarningMessage('Bloom: no package (bloom.json or Package.bloom) here.');
        return;
      }
      // What the editor has not saved would be formatted from disk, and then lost.
      await vscode.workspace.saveAll(false);
      const { command, args } = state.command(['fmt']);
      execFile(command, args, { cwd: root }, (error, stdout, stderr) => {
        state.output.append(stdout + stderr);
        if (error) {
          state.output.show(true);
          vscode.window.showWarningMessage(
            `Bloom: bloom fmt failed in ${root}: see the Bloom output.`,
          );
        } else {
          vscode.window.setStatusBarMessage(`Bloom: formatted ${root}`, 4000);
        }
      });
    }),
  );
}

module.exports = { activate };
