// Translations: the base text beside each string key in a `.bloom` file (the language server's
// inlay hints), and in the catalogs themselves the keys a locale misses of the base one (on the
// base's key, and once at the top of the catalog that misses them) and the ones only it has.
const fs = require('node:fs');
const vscode = require('vscode');

const { catalogFiles, catalogKeys, compareCatalogs } = require('./catalogs');
const { LANGUAGE } = require('./language');

function activate(state) {
  const diagnostics = vscode.languages.createDiagnosticCollection('bloom catalogs');
  const position = (text, offset) => {
    const before = text.slice(0, offset).split('\n');
    return new vscode.Position(before.length - 1, before.at(-1).length);
  };

  const check = () => {
    diagnostics.clear();
    for (const root of state.packages()) {
      const files = catalogFiles(root);
      if (files.length < 2) continue;
      const read = files.map((f) => {
        let text = '';
        try {
          text = fs.readFileSync(f.file, 'utf8');
        } catch {
          // Gone since it was listed.
        }
        return { ...f, text, keys: catalogKeys(text) };
      });
      const { base, others } = compareCatalogs(read);
      const [baseFile] = read;
      diagnostics.set(
        vscode.Uri.file(baseFile.file),
        base.map(([key, offset, locales]) => {
          const at = position(baseFile.text, offset);
          const d = new vscode.Diagnostic(
            new vscode.Range(at, at.translate(0, key.split('.').at(-1).length + 2)),
            `"${key}" is missing in ${locales.map((l) => `${l}.json`).join(', ')}: those locales show the ${baseFile.locale} text`,
            vscode.DiagnosticSeverity.Information,
          );
          d.source = 'bloom catalogs';
          return d;
        }),
      );
      for (const other of others) {
        const file = read.find((f) => f.file === other.file);
        const list = [];
        if (other.missing.length > 0) {
          const shown =
            other.missing.slice(0, 8).join(', ') + (other.missing.length > 8 ? ', …' : '');
          const d = new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 1),
            `${other.missing.length} key(s) of ${baseFile.locale}.json missing here: ${shown}`,
            vscode.DiagnosticSeverity.Warning,
          );
          d.source = 'bloom catalogs';
          list.push(d);
        }
        for (const [key, offset] of other.extra) {
          const at = position(file.text, offset);
          const d = new vscode.Diagnostic(
            new vscode.Range(at, at.translate(0, key.split('.').at(-1).length + 2)),
            `"${key}" is not in ${baseFile.locale}.json: no code reads it`,
            vscode.DiagnosticSeverity.Hint,
          );
          d.source = 'bloom catalogs';
          list.push(d);
        }
        diagnostics.set(vscode.Uri.file(other.file), list);
      }
    }
  };

  const watcher = vscode.workspace.createFileSystemWatcher('**/{locales,Localizable}/*.json');
  let timer;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(check, 200);
  };
  state.onStarted = [
    ...(state.onStarted ?? []),
    (connection) => {
      state.context.subscriptions.push(
        vscode.languages.registerInlayHintsProvider(LANGUAGE, {
          async provideInlayHints(document, range) {
            const hints = await connection.request('textDocument/inlayHint', {
              textDocument: { uri: document.uri.toString() },
              range: {
                start: { line: range.start.line, character: range.start.character },
                end: { line: range.end.line, character: range.end.character },
              },
            });
            return (hints ?? []).map((h) => {
              const hint = new vscode.InlayHint(
                new vscode.Position(h.position.line, h.position.character),
                h.label,
              );
              hint.paddingLeft = h.paddingLeft === true;
              if (h.tooltip) hint.tooltip = new vscode.MarkdownString(h.tooltip.value ?? h.tooltip);
              return hint;
            });
          },
        }),
      );
    },
  ];
  state.context.subscriptions.push(
    diagnostics,
    watcher,
    watcher.onDidChange(later),
    watcher.onDidCreate(later),
    watcher.onDidDelete(later),
  );
  check();
}

module.exports = { activate };
