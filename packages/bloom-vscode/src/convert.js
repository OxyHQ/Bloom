// Convert to Bloom (`Bloom: Convert to Bloom`, and a refactor on a React file's selection): the
// selection (or the file) goes through the repo's codemod (`@oxy.so/bloom-language-codemod`:
// NativeWind className JSX and Bloom JSX to the language, where it renders the same) and then
// `bloom migrate` (the language to `.bloom`), and the Bloom opens beside it, with what did not
// convert said.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');

const { codemodCommand, convertInput, languageDir, migrateOutput } = require('./convert-model');

const REACT = ['typescriptreact', 'javascriptreact', 'typescript', 'javascript'];

const exec = (command, args, options) =>
  new Promise((resolve) => {
    execFile(command, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (error, stdout, stderr) =>
      resolve({ ok: !error, out: `${stdout}${stderr}`, error }),
    );
  });

function activate(state) {
  const convert = async (uri, range) => {
    // The file the refactor or the menu was on, else the active one.
    const editor =
      vscode.window.visibleTextEditors.find(
        (e) => uri && e.document.uri.toString() === uri.toString(),
      ) ?? vscode.window.activeTextEditor;
    const document = editor?.document;
    if (!document || !REACT.includes(document.languageId)) {
      vscode.window.showWarningMessage(
        'Bloom: Convert to Bloom works on a React (.tsx) file or a selection of one.',
      );
      return;
    }
    const selection = range ?? editor.selection;
    const codemod = codemodCommand({
      setting: vscode.workspace.getConfiguration('bloom').get('codemodPath'),
      folders: [
        path.dirname(document.uri.fsPath),
        ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath),
      ],
    });
    if (!codemod) {
      vscode.window.showWarningMessage(
        'Bloom: no codemod. Install @oxy.so/bloom-language-codemod in the workspace, or set bloom.codemodPath to its cli.js.',
      );
      return;
    }
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bloom-convert-'));
    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Bloom: converting to Bloom…' },
        async () => {
          const input = convertInput(document.getText(), document.getText(selection));
          fs.mkdirSync(path.join(work, 'app'));
          fs.writeFileSync(path.join(work, 'app', 'Converted.tsx'), input);
          // The language the codemod reads, where it looks for it: the folder it converts.
          const language = languageDir([
            path.dirname(document.uri.fsPath),
            path.dirname(codemod.args[0]),
          ]);
          if (language) {
            fs.mkdirSync(path.join(work, 'node_modules', '@oxy.so'), { recursive: true });
            fs.symlinkSync(
              language,
              path.join(work, 'node_modules', '@oxy.so', 'bloom-language'),
              'dir',
            );
          }
          const out = path.join(work, 'out');
          let ran = await exec(codemod.command, [...codemod.args, work, '--out', out]);
          state.output.appendLine(ran.out);
          // A codemod pinned to another vocabulary than the language found: converted anyway, and
          // `bloom migrate` compiles the result before it is offered (a refusal says why).
          if (!ran.ok && ran.out.includes('speaks another vocabulary')) {
            ran = await exec(codemod.command, [
              ...codemod.args,
              work,
              '--out',
              out,
              '--allow-vocabulary-mismatch',
            ]);
            state.output.appendLine(ran.out);
          }
          const converted = path.join(out, 'files', 'app', 'Converted.tsx');
          // Nothing for the codemod to change: the selection is the language already (or plain TSX).
          const source = fs.existsSync(converted)
            ? converted
            : path.join(work, 'app', 'Converted.tsx');
          const { command, args } = state.command(['migrate', '--print', source]);
          const migrated = await exec(command, args, { cwd: path.dirname(source) });
          state.output.appendLine(migrated.out);
          const result = migrateOutput(migrated.out);
          const note =
            result.status === 'migrated'
              ? ''
              : `// bloom migrate: ${result.status}${result.reason ? ` (${result.reason})` : ''}: review what follows.\n`;
          const bloom = vscode.workspace.openTextDocument
            ? await vscode.workspace.openTextDocument({
                language: 'bloom',
                content: note + (result.bloom || input),
              })
            : undefined;
          if (bloom) await vscode.window.showTextDocument(bloom, vscode.ViewColumn.Beside);
          if (result.status !== 'migrated')
            vscode.window.showWarningMessage(
              `Bloom: ${result.status}${result.reason ? `: ${result.reason}` : ''}. See the Bloom output.`,
            );
        },
      );
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  };

  state.context.subscriptions.push(
    vscode.commands.registerCommand('bloom.convertToBloom', convert),
    vscode.languages.registerCodeActionsProvider(
      REACT,
      {
        provideCodeActions(document, range) {
          if (range.isEmpty) return [];
          const action = new vscode.CodeAction(
            'Convert to Bloom',
            vscode.CodeActionKind.RefactorRewrite,
          );
          action.command = {
            title: 'Convert to Bloom',
            command: 'bloom.convertToBloom',
            arguments: [document.uri, range],
          };
          return [action];
        },
      },
      { providedCodeActionKinds: [vscode.CodeActionKind.RefactorRewrite] },
    ),
  );
}

module.exports = { activate };
