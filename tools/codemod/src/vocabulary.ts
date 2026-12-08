/**
 * `bloom-language-codemod vocabulary <dir> [--write]`: moves an app's own Bloom sources to the
 * vocabulary the language speaks now. The toolbar rename (the page header became the top toolbar,
 * the page footer the bottom toolbar) changed a modifier and a node of the language; `.bloom`
 * modules and TS that call the language by the old names stop compiling against the new one, and
 * the codemod's own output already uses the new ones.
 *
 * Only what the spec renamed is here, and `vocabularyAgainst` checks the table against the
 * installed language: every new name is in its spec and no old one is.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { LANGUAGE_PACKAGE } from './table';

/** Old modifier name → the language's name now (`spec.modifiers`). */
export const MODIFIERS: Readonly<Record<string, string>> = {
  header: 'topToolbar',
  footer: 'bottomToolbar',
  headerPlacement: 'topToolbarPlacement',
  initialHeaderHeight: 'initialTopToolbarHeight',
  initialFooterHeight: 'initialBottomToolbarHeight',
};

/** Old node name → the language's name now (`spec.nodes`, capitalised as written). */
export const NODES: Readonly<Record<string, string>> = {
  Header: 'TopToolbar',
  PageFooter: 'BottomToolbar',
  AIChatHeader: 'AIChatTopToolbar',
  AIChatMobileHeader: 'AIChatMobileTopToolbar',
  ChatHeader: 'ChatTopToolbar',
};

/** A node's key in the spec: `Header` is `header`, `AIChatHeader` is `aiChatHeader`. */
const lower = (name: string): string =>
  /^[A-Z]+(?=[A-Z][a-z])/.test(name)
    ? name.replace(/^[A-Z]+(?=[A-Z][a-z])/, (m) => m.toLowerCase())
    : name.charAt(0).toLowerCase() + name.slice(1);

/** The table against the installed language: the problems found (none when it holds). */
export function vocabularyAgainst(spec: {
  modifiers: Record<string, unknown>;
  nodes: Record<string, unknown>;
}): string[] {
  const problems: string[] = [];
  for (const [from, to] of Object.entries(MODIFIERS)) {
    if (!(to in spec.modifiers)) problems.push(`modifier ${to} is not in the language`);
    if (from in spec.modifiers) problems.push(`modifier ${from} still is in the language`);
  }
  for (const [from, to] of Object.entries(NODES)) {
    if (!(lower(to) in spec.nodes)) problems.push(`node ${to} is not in the language`);
    if (lower(from) in spec.nodes) problems.push(`node ${from} still is in the language`);
  }
  return problems;
}

/** A source with the old names written as the new ones (`.header(` and `Header(`, whole words, calls only). */
export function renameVocabulary(source: string): { code: string; renamed: number } {
  let renamed = 0;
  const modifiers = new RegExp(`\\.(${Object.keys(MODIFIERS).join('|')})(?=\\()`, 'g');
  const nodes = new RegExp(`(?<![\\w.$])(${Object.keys(NODES).join('|')})(?=\\()`, 'g');
  let code = source.replace(modifiers, (_, name: string) => {
    renamed += 1;
    return `.${MODIFIERS[name]}`;
  });
  code = code.replace(nodes, (_, name: string) => {
    renamed += 1;
    return NODES[name] as string;
  });
  return { code, renamed };
}

/** A module declares `Header` itself: its calls of `Header(` are not the language's. */
const DECLARES = new RegExp(
  `\\b(?:view|struct|enum|fn|func|class|function|const|let)\\s+(?:${Object.keys(NODES).join('|')})\\b`,
);

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.') || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.(bloom|tsx?)$/.test(name) && !name.endsWith('.d.ts')) out.push(path);
  }
  return out.sort();
}

/** What `vocabulary` does to a directory: [file, calls renamed] for each file it changes. */
export function migrateVocabulary(dir: string, write: boolean): Array<[string, number]> {
  const changed: Array<[string, number]> = [];
  for (const path of sources(dir)) {
    const source = readFileSync(path, 'utf8');
    // A TS file is the language's only when it imports it.
    if (!path.endsWith('.bloom') && !source.includes('@oxy.so/bloom-language')) continue;
    if (DECLARES.test(source)) continue;
    let { code, renamed } = renameVocabulary(source);
    if (renamed === 0) continue;
    if (!path.endsWith('.bloom'))
      code = code.replace(
        /import\s*\{([^}]*)\}\s*from\s*'@oxy\.so\/bloom-language(?:\/[\w-]+)?'/g,
        (statement) =>
          statement.replace(
            new RegExp(`\\b(${Object.keys(NODES).join('|')})\\b`, 'g'),
            (n) => NODES[n] as string,
          ),
      );
    changed.push([relative(dir, path), renamed]);
    if (write) writeFileSync(path, code);
  }
  return changed;
}

export function installedSpec(): {
  modifiers: Record<string, unknown>;
  nodes: Record<string, unknown>;
} {
  return JSON.parse(readFileSync(join(LANGUAGE_PACKAGE, 'spec/language.json'), 'utf8'));
}

/** Whether the language speaks the names before the toolbar rename (`.header(`, `Header(`). */
export const isLegacyVocabulary = (spec: { modifiers: Record<string, unknown> }): boolean =>
  !('topToolbar' in spec.modifiers);

const turned = (table: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(table).map(([from, to]) => [to, from]));

/**
 * What the codemod writes, in the names of a language before the toolbar rename: its modifiers and
 * nodes by `MODIFIERS` and `NODES` turned round, and the language imports that name them. The codemod
 * knows one vocabulary (the language's now); an app on a released language before it builds with the
 * other.
 */
export function toLegacyVocabulary(code: string): string {
  const modifiers = turned(MODIFIERS);
  const nodes = turned(NODES);
  const modifierCalls = new RegExp(`\\.(${Object.keys(modifiers).join('|')})(?=\\()`, 'g');
  const nodeCalls = new RegExp(`(?<![\\w.$])(${Object.keys(nodes).join('|')})(?=\\()`, 'g');
  const nodeNames = new RegExp(`\\b(${Object.keys(nodes).join('|')})\\b`, 'g');
  return code
    .replace(/import\s*\{[^}]*\}\s*from\s*'@oxy\.so\/bloom-language(?:\/[\w-]+)?'/g, (statement) =>
      statement.replace(nodeNames, (name) => nodes[name] as string),
    )
    .replace(modifierCalls, (_, name: string) => `.${modifiers[name]}`)
    .replace(nodeCalls, (_, name: string) => nodes[name] as string);
}
