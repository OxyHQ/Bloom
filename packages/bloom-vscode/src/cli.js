// The `bloom` command the extension runs besides the language server (`bloom fmt`, `bloom dev
// web`, `bloom test`, `bloom run go`), and the packages it runs them in, apart from the extension
// so Node can test it without VS Code.
const fs = require('node:fs');
const path = require('node:path');

const MANIFESTS = ['bloom.json', 'Package.bloom'];

/**
 * The command that runs `bloom <args…>` with the compiler that serves the language server: the
 * same binary (or the shim Node runs), its `lsp` argument replaced by `args`.
 *
 * @param {{ command: string, args: string[] }} server
 * @param {string[]} args
 */
function cliCommand(server, args) {
  const prefix = server.args.slice(0, server.args.lastIndexOf('lsp'));
  return { command: server.command, args: [...prefix, ...args] };
}

/** Whether `dir` is a package: it holds a `bloom.json` or a `Package.bloom`. */
const isPackage = (dir, exists = fs.existsSync) =>
  MANIFESTS.some((name) => exists(path.join(dir, name)));

/** The package `file` is in: the nearest directory above it that is one. */
function packageRoot(file, exists = fs.existsSync) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (isPackage(dir, exists)) return dir;
    if (path.dirname(dir) === dir) return undefined;
  }
}

const SKIPPED = new Set(['node_modules', '.git', '.bloom', 'build', 'dist', 'android', 'ios']);

/**
 * The packages of the workspace's folders: each folder that is one, else the packages under it
 * (at most `depth` folders down; `node_modules`, `.bloom` and builds aside), sorted.
 */
function packagesIn(folders, depth = 4) {
  const found = new Set();
  const walk = (dir, left) => {
    if (isPackage(dir)) {
      found.add(dir);
      return;
    }
    if (left === 0) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries)
      if (entry.isDirectory() && !entry.name.startsWith('.') && !SKIPPED.has(entry.name))
        walk(path.join(dir, entry.name), left - 1);
  };
  for (const folder of folders) walk(folder, depth);
  return [...found].sort();
}

/** Whether the package at `root` is an app (it has `app/` or an `app` in its manifest), not a library. */
function isApp(root) {
  if (fs.existsSync(path.join(root, 'app'))) return true;
  try {
    const manifest = fs.readFileSync(path.join(root, 'bloom.json'), 'utf8');
    return /"app"\s*:/.test(manifest);
  } catch {
    try {
      return /\.app\(/.test(fs.readFileSync(path.join(root, 'Package.bloom'), 'utf8'));
    } catch {
      return false;
    }
  }
}

module.exports = { cliCommand, isApp, isPackage, packageRoot, packagesIn };
