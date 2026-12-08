// The routes view (Explorer > Bloom Routes): each route of the app with its address, from the
// language server's `bloom/routes` (the file routes of `app/`, or a hand-written `Routable`
// enum). A click opens its file; its inline actions open it in the browser through the dev
// server (asking for its values) and copy its address.
const path = require('node:path');
const vscode = require('vscode');

const { fillPattern, patternParams } = require('./urls');

class RoutesProvider {
  constructor(state) {
    this.state = state;
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
  }

  refresh() {
    this.changed.fire();
  }

  getTreeItem(element) {
    return element.item;
  }

  async getChildren(element) {
    if (element?.routes) return element.routes;
    const { connection } = this.state;
    if (!connection) return [];
    const apps = this.state.packages();
    const answers = await Promise.all(
      apps.map(async (root) => ({
        root,
        answer: await connection
          .request('bloom/routes', { uri: vscode.Uri.file(root).toString() })
          .catch(() => null),
      })),
    );
    const found = answers.filter(({ answer }) => answer?.routes?.length);
    const nodes = found.map(({ root, answer }) => this.app(root, answer));
    // One app: its routes at the top.
    return nodes.length === 1 ? nodes[0].routes : nodes;
  }

  app(root, answer) {
    const routes = answer.routes.map((route) => this.route(root, answer.enum, route));
    const item = new vscode.TreeItem(path.basename(root), vscode.TreeItemCollapsibleState.Expanded);
    item.description = `${routes.length} routes`;
    item.tooltip = root;
    item.iconPath = new vscode.ThemeIcon('package');
    return { item, routes };
  }

  route(root, enumName, route) {
    const item = new vscode.TreeItem(route.pattern, vscode.TreeItemCollapsibleState.None);
    const values = route.params.map((p) => `${p.label}: ${p.type}`).join(', ');
    item.description = `${enumName}.${route.name}${values ? `(${values})` : ''}${route.redirect ? ` → ${route.redirect}` : ''}`;
    item.tooltip = new vscode.MarkdownString(
      `\`${route.pattern}\`\n\n\`${enumName}.${route.name}\`${route.root ? ' (the root)' : ''}\n\n${vscode.Uri.parse(route.uri).fsPath}`,
    );
    item.iconPath = new vscode.ThemeIcon(
      route.root ? 'home' : route.redirect ? 'arrow-right' : 'symbol-enum-member',
    );
    item.contextValue = 'bloomRoute';
    item.resourceUri = vscode.Uri.parse(route.uri);
    item.command = {
      command: 'bloom.routes.openFile',
      title: 'Open the route’s file',
      arguments: [{ root, route }],
    };
    return { item, root, route };
  }
}

/** The address of `route` with its values asked for (an Optional one may be left empty). */
async function address(route) {
  const values = {};
  for (const param of patternParams(route.pattern)) {
    const value = await vscode.window.showInputBox({
      prompt: `${route.pattern}: the value of ${param.name}${param.optional ? ' (optional)' : ''}`,
      placeHolder: param.rest ? 'a/b/c' : param.name,
    });
    if (value === undefined) return undefined;
    values[param.name] = value;
  }
  return fillPattern(route.pattern, values);
}

function activate(state) {
  const provider = new RoutesProvider(state);
  state.routes = provider;
  const view = vscode.window.createTreeView('bloom.routes', {
    treeDataProvider: provider,
    showCollapseAll: true,
  });
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.bloom');
  let timer;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => provider.refresh(), 300);
  };
  const target = (node) => node?.route ?? undefined;
  state.onStarted = [...(state.onStarted ?? []), () => provider.refresh()];
  state.context.subscriptions.push(
    view,
    watcher,
    watcher.onDidCreate(later),
    watcher.onDidDelete(later),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (document.languageId === 'bloom') later();
    }),
    vscode.commands.registerCommand('bloom.routes.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('bloom.routes.openFile', async (node) => {
      const route = target(node);
      if (!route) return;
      const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(route.uri));
      const at = new vscode.Position(route.line, 0);
      await vscode.window.showTextDocument(document, { selection: new vscode.Range(at, at) });
    }),
    vscode.commands.registerCommand('bloom.routes.openInBrowser', async (node) => {
      const route = target(node);
      if (!route) return;
      const url = await address(route);
      if (url !== undefined) await state.dev?.open(url);
    }),
    vscode.commands.registerCommand('bloom.routes.preview', async (node) => {
      const route = target(node);
      if (!route) return;
      const url = await address(route);
      if (url !== undefined) await vscode.commands.executeCommand('bloom.preview.open', url);
    }),
    vscode.commands.registerCommand('bloom.routes.copyAddress', async (node) => {
      const route = target(node);
      if (!route) return;
      const url = await address(route);
      if (url === undefined) return;
      const full = state.dev?.url ? new URL(url, state.dev.url).href : url;
      await vscode.env.clipboard.writeText(full);
      vscode.window.setStatusBarMessage(`Bloom: copied ${full}`, 3000);
    }),
  );
}

module.exports = { activate, RoutesProvider };
