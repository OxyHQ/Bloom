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

/**
 * The sinks a vendored library holds in code the runtime never runs, each by file and by what it is: one not listed fails, and a listed
 * one no longer found fails too (the list only shrinks). maplibre-gl's (`map.ts`) are its attribution control's sanitizer (`DOMParser`)
 * and its popups' `setHTML` (`innerHTML`), both off (no attribution control is made, no popup), and its worker's fallback for a script
 * a plugin asks it to import (`eval`), which no map asks for.
 */
const VENDORED: Record<string, RegExp> = {
  'vendor/maplibre-gl.min.js DOMParser': /new\s+DOMParser\s*\(\)\.parseFromString/,
  'vendor/maplibre-gl.min.js innerHTML': /\.innerHTML=e;/,
  'vendor/maplibre-gl-worker.min.js eval': /globalThis\.eval\(n\)/,
};

test('no source of the runtime writes markup or code from a string', () => {
  const found: string[] = [];
  const vendored = new Set<string>();
  for (const file of sources(SRC)) {
    const name = file.slice(SRC.length + 1);
    const text = readFileSync(file, 'utf8');
    const listed = Object.entries(VENDORED).filter(([key]) => key.startsWith(`${name} `));
    if (listed.length > 0) {
      // A minified file is one long line: its sinks are counted by kind, each kind once.
      let rest = text;
      for (const [key, sink] of listed) {
        if (sink.test(rest)) vendored.add(key);
        rest = rest.replace(new RegExp(sink.source, 'g'), '');
      }
      if (SINKS.test(rest)) found.push(`${name}: a sink not listed in VENDORED`);
      continue;
    }
    text.split('\n').forEach((line, at) => {
      const code = line.replace(/\/\/.*$/, '');
      if (SINKS.test(code)) found.push(`${name}:${at + 1}: ${line.trim()}`);
    });
  }
  expect(found).toEqual([]);
  expect(Object.keys(VENDORED).filter((key) => !vendored.has(key))).toEqual([]);
});
