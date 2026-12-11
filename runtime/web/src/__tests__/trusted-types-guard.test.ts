// The Trusted Types guard: the runtime writes no markup into the page. A page that sends `require-trusted-types-for 'script'` (Mention's,
// whose chats hold end-to-end keys) throws on every string handed to an HTML sink, so a node builds its children with the DOM
// (`createElement`, `createElementNS`, `textContent`), never with `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`,
// `DOMParser`, `createContextualFragment`, `srcdoc`, `eval` or `new Function`. Clearing a node (`innerHTML = ''`) is no exception:
// `replaceChildren()` does it.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..');
const SINKS =
  /\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML\s*\(|document\.write(ln)?\s*\(|new\s+DOMParser\s*\(|createContextualFragment\s*\(|\.srcdoc\s*=|\beval\s*\(|new\s+Function\s*\(/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.(ts|js)$/.test(name) && !/\.d\.ts$/.test(name) ? [path] : [];
  });
}

test('no source of the runtime writes markup or code from a string', () => {
  const found: string[] = [];
  for (const file of sources(SRC)) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, at) => {
      const code = line.replace(/\/\/.*$/, '');
      if (SINKS.test(code)) found.push(`${file.slice(SRC.length + 1)}:${at + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
});
