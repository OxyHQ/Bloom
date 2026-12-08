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

export const InlayHintKind = { Type: 1, Parameter: 2 };

export class InlayHint {
  constructor(position, label, kind) {
    this.position = position;
    this.label = label;
    this.kind = kind;
  }
}
