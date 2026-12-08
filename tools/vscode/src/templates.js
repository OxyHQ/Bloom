// New-file templates (`Bloom: New Route`, `New Screen`, `New Component`, also on a folder of the
// Explorer): the file where `bloom new`'s layout puts it (`app/`, `components/<module>/`), opened.
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const cli = require('./cli');
const { componentTemplate, routeTemplate, screenTemplate } = require('./templates-model');

/** The package to add to (the folder's, when the command came from one), and the module folder it names. */
async function where(state, folder) {
  const root = folder?.fsPath
    ? cli.packageRoot(path.join(folder.fsPath, 'x'))
    : await state.package();
  if (!root) {
    vscode.window.showWarningMessage('Bloom: no package (bloom.json or Package.bloom) here.');
    return undefined;
  }
  // `components/feed/` (or a folder in it) names the module `Feed`.
  const rel = folder?.fsPath ? path.relative(root, folder.fsPath).split(path.sep) : [];
  const module = rel[0] && rel[0] !== 'app' && rel[1] ? rel[1] : undefined;
  return { root, module, folder: rel[0] };
}

async function create(root, template) {
  const file = path.join(root, template.file);
  if (fs.existsSync(file)) {
    vscode.window.showWarningMessage(`Bloom: ${template.file} is there already.`);
  } else {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, template.text);
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
  await vscode.window.showTextDocument(document);
}

function activate(state) {
  state.context.subscriptions.push(
    vscode.commands.registerCommand('bloom.new.route', async (folder) => {
      const at = await where(state, folder);
      if (!at) return;
      // A folder of `app/` is where the address starts.
      const prefix =
        at.folder === 'app'
          ? path.relative(path.join(at.root, 'app'), folder.fsPath).split(path.sep).join('/')
          : '';
      const address = await vscode.window.showInputBox({
        title: 'New route',
        prompt:
          'Its address as app/ writes it: settings, p/[id], @[handle], docs/[...rest], search/[[query]], (shop)/cart',
        value: prefix ? `${prefix}/` : '',
        validateInput: (value) =>
          /^[\w@()[\].+\-/]*$/.test(value) ? undefined : 'letters, digits, / [ ] ( ) @ . - +',
      });
      if (address === undefined) return;
      await create(at.root, routeTemplate(address));
    }),
    vscode.commands.registerCommand('bloom.new.screen', async (folder) => {
      const at = await where(state, folder);
      if (!at) return;
      const name = await vscode.window.showInputBox({
        title: 'New screen',
        prompt: 'Its name (Settings is SettingsScreen)',
      });
      if (!name) return;
      await create(at.root, screenTemplate(name, at.module ?? name));
    }),
    vscode.commands.registerCommand('bloom.new.component', async (folder) => {
      const at = await where(state, folder);
      if (!at) return;
      const name = await vscode.window.showInputBox({
        title: 'New component',
        prompt: 'Its name (PostCard)',
      });
      if (!name) return;
      await create(at.root, componentTemplate(name, at.module ?? name));
    }),
  );
}

module.exports = { activate };
