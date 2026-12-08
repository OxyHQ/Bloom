// Convert to Bloom, apart from VS Code so Node can test it: the module the codemod reads from a
// selection of a React file, the codemod the extension runs, and what `bloom migrate --print` says.
const fs = require('node:fs');
const path = require('node:path');

/**
 * The module to convert: the selection as it is when it declares something (a component, a
 * function), else (JSX alone) a component that returns it; the file's imports above either, so
 * the codemod knows where each name comes from.
 */
function convertInput(fileText, selection) {
  const imports = (fileText.match(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm) ?? []).join('\n');
  if (!selection.trim()) return fileText;
  const text = selection.trim();
  const declares = /^(export\s+)?(default\s+)?(function|const|let|class)\b/m.test(text);
  const body = declares ? text : `export function Converted() {\n  return (\n${text}\n  );\n}\n`;
  return `${imports}\n\n${body}\n`;
}

/**
 * The codemod's command: `bloom.codemodPath` (its `cli.js`, run by Node, or `cli.ts`, by Bun),
 * else the workspace's install (`node_modules/@oxy.so/bloom-language-codemod/lib/cli.js`), else a
 * Bloom checkout's sources (`packages/bloom-language-codemod/src/cli.ts`, by Bun).
 */
function codemodCommand({ setting, folders, exists = fs.existsSync }) {
  const run = (file) =>
    file.endsWith('.ts') ? { command: 'bun', args: [file] } : { command: 'node', args: [file] };
  if (setting) return run(setting);
  for (const folder of folders) {
    for (let dir = path.resolve(folder); ; dir = path.dirname(dir)) {
      const installed = path.join(
        dir,
        'node_modules',
        '@oxy.so',
        'bloom-language-codemod',
        'lib',
        'cli.js',
      );
      if (exists(installed)) return run(installed);
      const checkout = path.join(dir, 'packages', 'bloom-language-codemod', 'src', 'cli.ts');
      if (exists(checkout)) return run(checkout);
      if (path.dirname(dir) === dir) break;
    }
  }
  return undefined;
}

/**
 * The language the codemod converts to (`@oxy.so/bloom-language`, whose spec it reads): the app's
 * own install above the file first, else the one beside the codemod. The codemod reads it from the
 * folder it converts, which links it there.
 */
function languageDir(from, exists = fs.existsSync) {
  for (const start of from) {
    for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
      const language = path.join(dir, 'node_modules', '@oxy.so', 'bloom-language');
      if (exists(path.join(language, 'package.json'))) return language;
      if (path.dirname(dir) === dir) break;
    }
  }
  return undefined;
}

/** `bloom migrate --print`'s answer for one file: its Bloom (or the refused draft), its status and why. */
function migrateOutput(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const header = lines.findIndex((l) => l.startsWith('// ===== '));
  const status = /\(([^)]+)\)\s*$/.exec(lines[header] ?? '')?.[1] ?? 'refused';
  let end = lines.length;
  while (end > header + 1 && (lines[end - 1].trim() === '' || /^\S+\.tsx?: /.test(lines[end - 1])))
    end--;
  const verdict = lines.find((l) => /^\S+\.tsx?: /.test(l)) ?? '';
  return {
    bloom:
      header >= 0
        ? `${lines
            .slice(header + 1, end)
            .join('\n')
            .trim()}\n`
        : '',
    status,
    reason: verdict.replace(/^\S+\.tsx?: /, ''),
  };
}

module.exports = { codemodCommand, convertInput, languageDir, migrateOutput };
