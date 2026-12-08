// LSP's values as VS Code's, apart from the extension so Node can test them with a stand-in
// for the `vscode` module (test/fake-vscode.mjs): each takes the module it builds with.

const toPosition = (vscode, position) => new vscode.Position(position.line, position.character);

const toRange = (vscode, range) =>
  new vscode.Range(range.start.line, range.start.character, range.end.line, range.end.character);

const fromPosition = (position) => ({ line: position.line, character: position.character });

const fromRange = (range) => ({ start: fromPosition(range.start), end: fromPosition(range.end) });

const toLocation = (vscode, location) =>
  new vscode.Location(vscode.Uri.parse(location.uri), toRange(vscode, location.range));

const toMarkdown = (vscode, contents) => {
  if (contents == null) return undefined;
  const value = typeof contents === 'string' ? contents : contents.value;
  const markdown = new vscode.MarkdownString(value);
  // Links to the docs and to a file of the package (`command:` stays off).
  markdown.supportHtml = false;
  return markdown;
};

/** A `CompletionItem`: its snippet, its edits elsewhere (an `import`), its sort and docs. */
function toCompletionItem(vscode, item) {
  // LSP's kinds are one more than VS Code's.
  const completion = new vscode.CompletionItem(item.label, item.kind - 1);
  completion.detail = item.detail;
  if (item.documentation) completion.documentation = toMarkdown(vscode, item.documentation);
  if (item.sortText) completion.sortText = item.sortText;
  if (item.filterText) completion.filterText = item.filterText;
  const snippet = item.insertTextFormat === 2;
  const text = item.textEdit?.newText ?? item.insertText;
  if (text != null) completion.insertText = snippet ? new vscode.SnippetString(text) : text;
  if (item.textEdit) completion.range = toRange(vscode, item.textEdit.range);
  if (item.additionalTextEdits?.length)
    completion.additionalTextEdits = item.additionalTextEdits.map((edit) =>
      vscode.TextEdit.replace(toRange(vscode, edit.range), edit.newText),
    );
  return completion;
}

/** A `WorkspaceEdit` of LSP's `changes` (uri to edits) and `documentChanges` (file creations too). */
function toWorkspaceEdit(vscode, edit) {
  const out = new vscode.WorkspaceEdit();
  if (!edit) return out;
  for (const [uri, edits] of Object.entries(edit.changes ?? {}))
    for (const change of edits)
      out.replace(vscode.Uri.parse(uri), toRange(vscode, change.range), change.newText);
  for (const change of edit.documentChanges ?? []) {
    if (change.kind === 'create') {
      out.createFile(vscode.Uri.parse(change.uri), { ignoreIfExists: true });
      continue;
    }
    if (!change.textDocument) continue;
    for (const text of change.edits)
      out.replace(
        vscode.Uri.parse(change.textDocument.uri),
        toRange(vscode, text.range),
        text.newText,
      );
  }
  return out;
}

const SEVERITIES = ['Error', 'Warning', 'Information', 'Hint'];

/** A `Diagnostic` with its `B` code (linked to its docs when the server names them). */
function toDiagnostic(vscode, d) {
  const severity = vscode.DiagnosticSeverity[SEVERITIES[(d.severity ?? 1) - 1] ?? 'Error'];
  const diagnostic = new vscode.Diagnostic(toRange(vscode, d.range), d.message, severity);
  diagnostic.code = d.codeDescription?.href
    ? { value: d.code, target: vscode.Uri.parse(d.codeDescription.href) }
    : d.code;
  diagnostic.source = d.source;
  return diagnostic;
}

/** The LSP form of a diagnostic VS Code hands a code action back. */
function fromDiagnostic(diagnostic) {
  const code = typeof diagnostic.code === 'object' ? diagnostic.code?.value : diagnostic.code;
  return {
    range: fromRange(diagnostic.range),
    message: diagnostic.message,
    code,
    source: diagnostic.source,
    severity: (diagnostic.severity ?? 0) + 1,
  };
}

/** A `CodeAction` (its edit, or its command). */
function toCodeAction(vscode, action, diagnostics = []) {
  const kind =
    action.kind === 'quickfix'
      ? vscode.CodeActionKind.QuickFix
      : action.kind?.startsWith('refactor')
        ? vscode.CodeActionKind.Refactor.append(
            action.kind.split('.').slice(1).join('.') || 'bloom',
          )
        : vscode.CodeActionKind.Empty.append(action.kind ?? 'bloom');
  const out = new vscode.CodeAction(action.title, kind);
  if (action.edit) out.edit = toWorkspaceEdit(vscode, action.edit);
  if (action.command)
    out.command = {
      title: action.command.title,
      command: action.command.command,
      arguments: action.command.arguments,
    };
  out.isPreferred = action.isPreferred === true;
  // The editor's own diagnostics the action fixes, by their code and place.
  const fixed = (action.diagnostics ?? []).map((d) =>
    diagnostics.find(
      (own) =>
        (typeof own.code === 'object' ? own.code?.value : own.code) === d.code &&
        own.range.start.line === d.range.start.line,
    ),
  );
  if (fixed.some(Boolean)) out.diagnostics = fixed.filter(Boolean);
  return out;
}

function toSignatureHelp(vscode, help) {
  if (!help?.signatures?.length) return null;
  const out = new vscode.SignatureHelp();
  out.signatures = help.signatures.map((signature) => {
    const info = new vscode.SignatureInformation(
      signature.label,
      toMarkdown(vscode, signature.documentation),
    );
    info.parameters = (signature.parameters ?? []).map(
      (p) => new vscode.ParameterInformation(p.label, toMarkdown(vscode, p.documentation)),
    );
    return info;
  });
  out.activeSignature = help.activeSignature ?? 0;
  out.activeParameter = help.activeParameter ?? 0;
  return out;
}

module.exports = {
  fromDiagnostic,
  fromPosition,
  fromRange,
  toCodeAction,
  toCompletionItem,
  toDiagnostic,
  toLocation,
  toMarkdown,
  toPosition,
  toRange,
  toSignatureHelp,
  toWorkspaceEdit,
};
