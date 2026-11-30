// The benches' static server (ADR 0004). Each build's files are listed once, before the server
// starts, and a request only picks a file from that list by its exact URL path: no part of a
// request ever becomes a filesystem path, so it cannot leave the build (`..`, an absolute path).
//
//   const server = await serve({ react: dir, dom: dir })   // /react/…, /dom/…
//   const server = await serve({ '': dir })                // /…
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

/** Every file under `root`, keyed by its URL path under `prefix` (`/dom/entry.js`). */
function list(root, prefix) {
  const files = new Map();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    files.set(`${prefix}/${relative(root, file).split(sep).join('/')}`, file);
  }
  const index = files.get(`${prefix}/index.html`);
  if (index) {
    files.set(`${prefix}/`, index);
    if (prefix) files.set(prefix, index);
  }
  return files;
}

/** Serves `builds` (name → directory; the name '' serves at the root) on a free local port. */
export function serve(builds) {
  const files = new Map();
  for (const [name, root] of Object.entries(builds)) {
    for (const [path, file] of list(root, name ? `/${name}` : '')) files.set(path, file);
  }
  const server = createServer((req, res) => {
    const file = files.get(req.url.split('?')[0]);
    if (!file) return res.writeHead(404).end();
    let body;
    try {
      body = readFileSync(file);
    } catch {
      return res.writeHead(404).end();
    }
    res
      .writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      })
      .end(body);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
