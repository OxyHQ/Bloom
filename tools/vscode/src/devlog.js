// What `bloom dev web` says, read apart from VS Code so Node can test it: the page's address on
// its stdout, the page's errors it prints (`bloom dev: page error: …` and the stack under it),
// and its live channel (`/@dev/events`, server-sent events: `hello`, `error` with the compile
// problems, `update`, `reload`).
const fs = require('node:fs');
const path = require('node:path');

/** `bloom dev: the page is at http://localhost:8081/  (…)` → `http://localhost:8081/`. */
function pageAddress(line) {
  return /the page is at (http:\/\/\S+?\/)(?:\s|$)/.exec(line)?.[1];
}

/**
 * Splits the server's stderr into the page's errors: a block starts at `bloom dev: page ` and
 * holds the lines under it (the stack) until the next `bloom dev:` line. `onError` gets each
 * block's kind (`error`, `unhandled rejection`, `console.error`) and text.
 */
class PageErrors {
  constructor(onError) {
    this.onError = onError;
    this.pending = '';
    this.block = undefined;
  }

  push(chunk) {
    this.pending += chunk;
    const lines = this.pending.split('\n');
    this.pending = lines.pop();
    for (const line of lines) this.line(line);
    // A block is printed in one write: what came with it is all of it.
    if (this.pending === '') this.flush();
  }

  line(line) {
    if (line.startsWith('bloom dev:')) {
      this.flush();
      const page = /^bloom dev: page (error|unhandled rejection|console\.error): ?(.*)$/.exec(line);
      if (page) this.block = { kind: page[1], lines: [page[2]] };
      return;
    }
    if (this.block) this.block.lines.push(line);
  }

  flush() {
    if (!this.block) return;
    const { kind, lines } = this.block;
    this.block = undefined;
    while (lines.length > 1 && lines.at(-1).trim() === '') lines.pop();
    this.onError(kind, lines.join('\n'));
  }
}

/** Splits a server-sent-events stream into its events' data, parsed as JSON. */
class Events {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.pending = '';
  }

  push(chunk) {
    this.pending += chunk;
    for (let end = this.pending.indexOf('\n\n'); end >= 0; end = this.pending.indexOf('\n\n')) {
      const event = this.pending.slice(0, end);
      this.pending = this.pending.slice(end + 2);
      const data = event
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data) continue;
      try {
        this.onEvent(JSON.parse(data));
      } catch {
        // Not JSON: not an event of the server's.
      }
    }
  }
}

/**
 * The compile problems of an event as diagnostics by file: `{ file, line, column, code,
 * message }` (1-based, `file` relative to the page's root `base`) → `[{ file, range, code,
 * message }]` with an absolute file and a 0-based range over the word there.
 */
function problemDiagnostics(base, problems, manifest) {
  return (problems ?? []).map((problem) => {
    const file = problem.file ? path.resolve(base, problem.file) : manifest;
    const line = Math.max(0, (problem.line || 1) - 1);
    const character = Math.max(0, (problem.column || 1) - 1);
    return {
      file,
      range: { start: { line, character }, end: { line, character: character + 1 } },
      code: problem.code,
      message: problem.message,
    };
  });
}

/**
 * Where a page error comes from: the first frame of its stack in one of the page's `.bloom`
 * modules (`/@m/components/chat/Chat.bloom?v=3:120:9`, served from the root `base`), at the line
 * of the declaration of the function the frame names when the file has one (the stack names the
 * generated script's line, not the source's), else at the file's first line. None when no frame
 * is the page's.
 */
function pageErrorPlace(base, text, read = (file) => fs.readFileSync(file, 'utf8')) {
  const frame =
    /(?:at (?:async )?([\w$.]+) \()?[^\s(]*\/@m\/([^?\s:)]+\.bloom)(?:\?[^:\s)]*)?:\d+:\d+/;
  for (const line of text.split('\n')) {
    const found = frame.exec(line);
    if (!found) continue;
    const [, fn, id] = found;
    const file = path.resolve(base, decodeURIComponent(id));
    let source = '';
    try {
      source = read(file);
    } catch {
      continue;
    }
    // `Chat`, `Chat$dom`, `ChatScreen.body`: the declaration's name.
    const name = fn?.split('.').at(-1)?.replace(/\$.*$/, '');
    let at = 0;
    if (name) {
      const lines = source.split('\n');
      const declared = new RegExp(`\\b(struct|func|view|fn|class|enum|let|var)\\s+${name}\\b`);
      const index = lines.findIndex((l) => declared.test(l));
      if (index >= 0) at = index;
    }
    return { file, line: at };
  }
  return undefined;
}

module.exports = { Events, PageErrors, pageAddress, pageErrorPlace, problemDiagnostics };
