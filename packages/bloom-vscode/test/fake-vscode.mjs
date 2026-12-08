// A stand-in for the `vscode` module: the classes src/protocol.js and the other
// VS Code-free parts build with, as plain records the tests can compare.

export class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

export class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = new Position(startLine, startCharacter);
    this.end = new Position(endLine, endCharacter);
  }
}

export const Uri = {
  parse: (value) => ({ scheme: value.split(':')[0], value, toString: () => value }),
  file: (path) => ({ scheme: 'file', fsPath: path, toString: () => `file://${path}` }),
};

export class Location {
  constructor(uri, range) {
    this.uri = uri;
    this.range = range;
  }
}

export class MarkdownString {
  constructor(value = '') {
    this.value = value;
  }
}

export class SnippetString {
  constructor(value) {
    this.value = value;
  }
}

export class CompletionItem {
  constructor(label, kind) {
    this.label = label;
    this.kind = kind;
  }
}

export const TextEdit = {
  replace: (range, newText) => ({ range, newText }),
  insert: (position, newText) => ({ range: { start: position, end: position }, newText }),
};

export class WorkspaceEdit {
  constructor() {
    this.edits = [];
  }
  replace(uri, range, newText) {
    this.edits.push({ uri: uri.toString(), range, newText });
  }
  insert(uri, position, newText) {
    this.edits.push({ uri: uri.toString(), range: { start: position, end: position }, newText });
  }
  createFile(uri, options) {
    this.edits.push({ create: uri.toString(), options });
  }
}

export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };

export class Diagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
  }
}

class Kind {
  constructor(value) {
    this.value = value;
  }
  append(part) {
    return new Kind(this.value ? `${this.value}.${part}` : part);
  }
}

export const CodeActionKind = {
  Empty: new Kind(''),
  QuickFix: new Kind('quickfix'),
  Refactor: new Kind('refactor'),
  RefactorRewrite: new Kind('refactor.rewrite'),
  RefactorExtract: new Kind('refactor.extract'),
};

export class CodeAction {
  constructor(title, kind) {
    this.title = title;
    this.kind = kind;
  }
}

export class SignatureHelp {}

export class SignatureInformation {
  constructor(label, documentation) {
    this.label = label;
    this.documentation = documentation;
  }
}

export class ParameterInformation {
  constructor(label, documentation) {
    this.label = label;
    this.documentation = documentation;
  }
}

export class Color {
  constructor(red, green, blue, alpha) {
    Object.assign(this, { red, green, blue, alpha });
  }
}

export class ColorInformation {
  constructor(range, color) {
    this.range = range;
    this.color = color;
  }
}

export class ColorPresentation {
  constructor(label) {
    this.label = label;
  }
}

export const ColorThemeKind = { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 };

export const InlayHintKind = { Type: 1, Parameter: 2 };

export class InlayHint {
  constructor(position, label, kind) {
    this.position = position;
    this.label = label;
    this.kind = kind;
  }
}

// ---- The editor's services, recording what the extension registers -------------------------

export const registered = { commands: new Map(), providers: [], views: new Map(), statusBar: [] };

const disposable = () => ({ dispose() {} });
const event = () => () => disposable();

export class EventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (listener) => {
      this.listeners.push(listener);
      return disposable();
    };
  }
  fire(value) {
    for (const listener of this.listeners) listener(value);
  }
  dispose() {}
}

export const ThemeColor = class {
  constructor(id) {
    this.id = id;
  }
};
export const ThemeIcon = class {
  constructor(id) {
    this.id = id;
  }
};
export const StatusBarAlignment = { Left: 1, Right: 2 };
export const ViewColumn = { Active: -1, Beside: -2, One: 1, Two: 2 };
export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };
export const ProgressLocation = { Notification: 15, Window: 10 };
export const ConfigurationTarget = { Global: 1, Workspace: 2 };
export const TestRunProfileKind = { Run: 1, Debug: 2, Coverage: 3 };

export class TreeItem {
  constructor(label, collapsibleState) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export class TestMessage {
  constructor(message) {
    this.message = message;
  }
}

const settings = new Map();

export const workspace = {
  workspaceFolders: [],
  isTrusted: true,
  textDocuments: [],
  getConfiguration: (section) => ({
    get: (key, fallback) => settings.get(`${section}.${key}`) ?? fallback,
    update: async (key, value) => settings.set(`${section}.${key}`, value),
  }),
  createFileSystemWatcher: () => ({
    onDidChange: event(),
    onDidCreate: event(),
    onDidDelete: event(),
    dispose() {},
  }),
  onDidOpenTextDocument: event(),
  onDidChangeTextDocument: event(),
  onDidSaveTextDocument: event(),
  onDidCloseTextDocument: event(),
  onDidChangeConfiguration: event(),
  saveAll: async () => true,
  applyEdit: async () => true,
  openTextDocument: async (uri) => ({ uri }),
  fs: { writeFile: async () => {}, createDirectory: async () => {} },
};
export const __settings = settings;

const output = () => ({ append() {}, appendLine() {}, show() {}, clear() {}, dispose() {} });

export const window = {
  activeTextEditor: undefined,
  activeColorTheme: { kind: 2 },
  visibleTextEditors: [],
  createOutputChannel: output,
  createStatusBarItem: () => {
    const item = { show() {}, hide() {}, dispose() {} };
    registered.statusBar.push(item);
    return item;
  },
  showWarningMessage: async () => undefined,
  showInformationMessage: async () => undefined,
  showErrorMessage: async () => undefined,
  showQuickPick: async () => undefined,
  showInputBox: async () => undefined,
  setStatusBarMessage: () => disposable(),
  registerTreeDataProvider: (id, provider) => {
    registered.views.set(id, provider);
    return disposable();
  },
  createTreeView: (id, options) => {
    registered.views.set(id, options.treeDataProvider);
    return { dispose() {}, reveal() {} };
  },
  registerWebviewPanelSerializer: () => disposable(),
  onDidChangeActiveTextEditor: event(),
  onDidChangeTextEditorSelection: event(),
  showTextDocument: async () => ({}),
  withProgress: async (_, task) => task({ report() {} }),
  createTerminal: () => ({ show() {}, sendText() {}, dispose() {} }),
  createWebviewPanel: () => ({
    webview: {
      html: '',
      onDidReceiveMessage: event(),
      postMessage: async () => true,
      asWebviewUri: (u) => u,
      cspSource: 'vscode-resource:',
    },
    onDidDispose: event(),
    reveal() {},
    dispose() {},
  }),
};

export const commands = {
  registerCommand: (id, handler) => {
    registered.commands.set(id, handler);
    return disposable();
  },
  executeCommand: async () => undefined,
};

const provider =
  (kind) =>
  (...args) => {
    registered.providers.push({ kind, args });
    return disposable();
  };

export const languages = {
  createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }),
  registerHoverProvider: provider('hover'),
  registerDefinitionProvider: provider('definition'),
  registerReferenceProvider: provider('references'),
  registerCompletionItemProvider: provider('completion'),
  registerRenameProvider: provider('rename'),
  registerSignatureHelpProvider: provider('signatureHelp'),
  registerCodeActionsProvider: provider('codeActions'),
  registerDocumentFormattingEditProvider: provider('formatting'),
  registerColorProvider: provider('color'),
  registerInlayHintsProvider: provider('inlayHints'),
};

export const env = {
  openExternal: async () => true,
  asExternalUri: async (uri) => uri,
  clipboard: { writeText: async () => {} },
};

class TestItems {
  constructor() {
    this.map = new Map();
  }
  get size() {
    return this.map.size;
  }
  get(id) {
    return this.map.get(id);
  }
  add(item) {
    this.map.set(item.id, item);
  }
  delete(id) {
    this.map.delete(id);
  }
  replace(items) {
    this.map = new Map(items.map((item) => [item.id, item]));
  }
  forEach(callback) {
    for (const item of this.map.values()) callback(item);
  }
}

export const tests = {
  createTestController: (id, label) => {
    const controller = {
      id,
      label,
      items: new TestItems(),
      profiles: [],
      createRunProfile: (name, kind, handler) => {
        controller.profiles.push({ name, kind, handler });
        return disposable();
      },
      createTestItem: (itemId, itemLabel, uri) => {
        const item = { id: itemId, label: itemLabel, uri, children: new TestItems() };
        const add = item.children.add.bind(item.children);
        item.children.add = (child) => {
          child.parent = item;
          add(child);
        };
        const replace = item.children.replace.bind(item.children);
        item.children.replace = (children) => {
          for (const child of children) child.parent = item;
          replace(children);
        };
        return item;
      },
      createTestRun: () => {
        const run = { results: new Map(), output: '' };
        for (const kind of ['started', 'passed', 'failed', 'skipped', 'errored'])
          run[kind] = (item, message) => run.results.set(item.id, { kind, message });
        run.appendOutput = (text) => {
          run.output += text;
        };
        run.end = () => {};
        controller.lastRun = run;
        return run;
      },
      dispose() {},
    };
    registered.testControllers = [...(registered.testControllers ?? []), controller];
    return controller;
  },
};
