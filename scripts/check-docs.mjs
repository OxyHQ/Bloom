#!/usr/bin/env node

/**
 * The docs follow the public API. Two checks:
 *
 * 1. `--changes <base>` (CI, a pull request or a merge-queue entry): a change that adds, removes or
 *    changes a public API also changes something under `docs/`, or says it needs no docs. The API is
 *    what an app writes against:
 *    - a `public` declaration of the standard library or of BloomUI (`stdlib/`, `ui/Sources/`,
 *      `ui/social/Sources/`; tests aside): a line declaring one added, removed or changed;
 *    - the language's spec, `compiler/spec/language.json` (its nodes, modifiers and tokens);
 *    - the keys `bloom.json` and `App(…)` take (the `*_KEYS` and `*_LABELS` lists of
 *      `compiler/crates/lang/src/layout.rs` and `package.rs`).
 *    A change that is internal only (a rename no app sees, a fix to a doc comment's words) opts out
 *    with the pull request's label `no-docs-needed`, or a line `Docs: none (why)` in its description
 *    (`bun run ship` writes the commits' messages there, so a commit can carry it). The opt-out
 *    text reaches the script in `DOCS_OPT_OUT` (the labels and the description, as the workflow reads
 *    them from the pull request).
 *    Why: the docs drifted from the API (BloomUI modules with no page, an app's `web` settings the
 *    toolchain's table did not list) while each change was reviewed for its code alone.
 *
 * 3. Always: a list of links in a page is one link per line (`crowdedLines`), and the reference pages state no count of
 *    what they list. Why: the modifiers' and tokens' pages held each list on one line ("Taken by: …", the index of every
 *    token set) under a count ("Every modifier the language has (786)"), so every pull request that added a modifier, a node
 *    or a token conflicted with every other one there. One per line, two additions touch different lines; a soft line break
 *    renders as the space it replaced.
 *
 * 2. Always: every page of the docs site (`docs/**.mdx`) is published, matched by
 *    `bloom-language.docs.config.json`'s `docsInclude`. Why: the index linked pages the site never
 *    synced (BloomGO, the spacing scale, Stories, the sidebar's tree, releasing), so its links 404'd.
 *
 * Usage: node scripts/check-docs.mjs [--changes <base>]
 */

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The label that says a change needs no docs. */
export const OPT_OUT_LABEL = 'no-docs-needed';

/** Bloom source whose `public` declarations are API: the standard library and BloomUI, tests aside. */
const API_SOURCES = /^(stdlib\/|ui\/Sources\/|ui\/social\/Sources\/).*\.bloom$/;
const TESTS = /(^|\/)Tests\/|\.test\.bloom$|(^|\/)\.bloom\//;
/** The language's spec: every node, modifier and token set an app writes. */
/** The language's spec: language.json and its entries, one file each (compiler/spec/load.cjs). */
const isSpecFile = (file) =>
  /^compiler\/spec\/(language\.json|(nodes|modifiers|enums|signatures)\/[^/]+\.json)$/.test(file);
/** Where `bloom.json`'s keys and `App(…)`'s labels are listed. */
const KEY_LISTS = ['compiler/crates/lang/src/layout.rs', 'compiler/crates/lang/src/package.rs'];
/** A line that declares something public (attributes before it allowed: `@Observable public final class`). */
const PUBLIC_LINE = /^\s*(@[\w.]+(\([^)]*\))?\s+)*public\b/;

/** Whether a changed file is a Bloom source whose public declarations are API. */
export function isApiSource(file) {
  return API_SOURCES.test(file) && !TESTS.test(file);
}

/**
 * The public declarations a change adds or removes, from the unified diffs of its API files
 * (`{ file: diff }`), as `file: + line` / `file: - line`. A line removed and added unchanged, in the same
 * file or another (a move, a reorder, a split into files), is no change.
 */
export function publicLineChanges(diffs) {
  const added = [];
  const removed = [];
  for (const [file, diff] of Object.entries(diffs)) {
    for (const line of diff.split('\n')) {
      if (line.startsWith('+++') || line.startsWith('---')) continue;
      const sign = line[0];
      if (sign !== '+' && sign !== '-') continue;
      const text = line.slice(1).trim();
      if (PUBLIC_LINE.test(text)) (sign === '+' ? added : removed).push({ file, text });
    }
  }
  const unmatched = (these, those, sign) => {
    const left = new Map();
    for (const { text } of those) left.set(text, (left.get(text) ?? 0) + 1);
    return these.flatMap(({ file, text }) => {
      const n = left.get(text) ?? 0;
      if (n > 0) {
        left.set(text, n - 1);
        return [];
      }
      return [`${file}: ${sign} ${text}`];
    });
  };
  return [...unmatched(added, removed, '+'), ...unmatched(removed, added, '-')];
}

/** The string lists named `*_KEYS` or `*_LABELS` in a Rust source: `{ NAME: Set<string> }`. */
export function keyLists(source) {
  const lists = {};
  const decl = /const\s+([A-Z_]*(?:KEYS|LABELS))\s*:\s*&\[&str\]\s*=\s*&\[([\s\S]*?)\];/g;
  for (const [, name, body] of source.matchAll(decl)) {
    lists[name] = new Set([...body.matchAll(/"([^"]*)"/g)].map((m) => m[1]));
  }
  return lists;
}

/** The keys added to or removed from the lists between two versions of a source, as `NAME +key`. */
export function keyChanges(before, after) {
  const a = keyLists(before);
  const b = keyLists(after);
  const out = [];
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const was = a[name] ?? new Set();
    const is = b[name] ?? new Set();
    for (const key of is) if (!was.has(key)) out.push(`${name} +${key}`);
    for (const key of was) if (!is.has(key)) out.push(`${name} -${key}`);
  }
  return out;
}

/** Whether the pull request says it needs no docs: the label, or a `Docs: none` line in its description. */
export function optedOut(text) {
  return (text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .some((line) => line === OPT_OUT_LABEL || /^docs:\s*none\b/i.test(line));
}

/**
 * What a change does to the public API, from its changed files and a reader of each side
 * (`diffOf(file)`, `show(rev, file)`): a list of reasons, empty when it touches none.
 */
export function apiChanges(files, { diffOf, before, after }) {
  const reasons = [];
  const spec = files.filter(isSpecFile);
  if (spec.length) reasons.push(`${spec.join(', ')}: the language's nodes, modifiers or tokens`);
  const sources = files.filter(isApiSource);
  reasons.push(
    ...publicLineChanges(Object.fromEntries(sources.map((file) => [file, diffOf(file)]))),
  );
  for (const file of files.filter((f) => KEY_LISTS.includes(f))) {
    for (const change of keyChanges(before(file), after(file))) reasons.push(`${file}: ${change}`);
  }
  return reasons;
}

/** Whether the change touches the docs. */
export function touchesDocs(files) {
  return files.some((f) => f.startsWith('docs/'));
}

/** Whether `rel` (under docs/) is matched by a `docsInclude` pattern, as the website's sync reads them. */
export function included(rel, patterns) {
  return patterns.some((p) => {
    const pattern = p.replace(/\/+$/, '');
    if (rel === pattern || rel.startsWith(`${pattern}/`)) return true;
    if (pattern.endsWith('/*')) return rel.startsWith(`${pattern.slice(0, -2)}/`);
    if (!pattern.includes('*')) return false;
    const escaped = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`^${escaped.join('[^/]*')}$`).test(rel);
  });
}

/** A line that lists what changes often: "Taken by: …", "Read by these nodes' …", "Narrower on: …". */
const LIST_LINE = /^(\s*-\s+)?(Taken by|Read by|Narrower on)\b/;
/** A count of what a reference page lists, which every addition changes: "has (786)", "against (295)", "the 66 nodes". */
const COUNT = /\b(has|against) \(\d+\)|\bthe \d+ (nodes|modifiers|token sets)\b/;

/** The 1-based numbers of `text`'s lines that hold several links where one per line is the rule, or a count (above). */
export function crowdedLines(text) {
  const crowded = [];
  text.split('\n').forEach((line, i) => {
    if (line.trimStart().startsWith('|')) return;
    // Entries a comma separates, each a link (with what it narrows to in parentheses): "[a](#a), [b](#b)".
    const entries = line.split('), [').length;
    if (entries > 6 || (LIST_LINE.test(line) && entries > 1) || COUNT.test(line))
      crowded.push(i + 1);
  });
  return crowded;
}

/** The `.mdx` pages under `docs` that the site would not publish. */
export function unpublished(pages, patterns) {
  return pages.filter((page) => !included(page, patterns));
}

function git(root, args) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr}`);
  return run.stdout;
}

function mdxPages(dir, root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return mdxPages(full, root);
    return entry.name.endsWith('.mdx') ? [relative(root, full)] : [];
  });
}

function main(argv) {
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  let failed = false;

  const config = JSON.parse(readFileSync(join(root, 'bloom-language.docs.config.json'), 'utf8'));
  const missing = unpublished(
    mdxPages(join(root, 'docs'), join(root, 'docs')),
    config.docsInclude ?? [],
  );
  for (const page of missing) {
    console.error(
      `  FAIL docs/${page} is not published: add it to docsInclude in bloom-language.docs.config.json`,
    );
  }
  if (missing.length) failed = true;
  else console.log('  ok   every docs page is published (docsInclude)');

  let crowded = 0;
  for (const page of mdxPages(join(root, 'docs'), join(root, 'docs'))) {
    for (const line of crowdedLines(readFileSync(join(root, 'docs', page), 'utf8'))) {
      console.error(
        `  FAIL docs/${page}:${line}: one link per line in a list, and no count of what a page lists, so two changes that add to it touch different lines`,
      );
      crowded += 1;
    }
  }
  if (crowded) failed = true;
  else console.log('  ok   every list of links is one per line');

  const at = argv.indexOf('--changes');
  if (at >= 0) {
    const base = argv[at + 1];
    if (!base) {
      console.error('--changes takes the commit the change is measured from');
      return 2;
    }
    const files = git(root, ['diff', '--name-only', base, 'HEAD']).split('\n').filter(Boolean);
    const show = (rev, file) => {
      const run = spawnSync('git', ['show', `${rev}:${file}`], { cwd: root, encoding: 'utf8' });
      return run.status === 0 ? run.stdout : '';
    };
    const reasons = apiChanges(files, {
      diffOf: (file) => git(root, ['diff', '--unified=0', base, 'HEAD', '--', file]),
      before: (file) => show(base, file),
      after: (file) => show('HEAD', file),
    });
    if (reasons.length === 0) {
      console.log('  ok   no public API changed');
    } else if (touchesDocs(files)) {
      console.log(`  ok   the public API changed (${reasons.length}) and so did docs/`);
    } else if (optedOut(process.env.DOCS_OPT_OUT)) {
      console.log(
        `  ok   the public API changed (${reasons.length}); the pull request says no docs are needed`,
      );
    } else {
      failed = true;
      console.error('  FAIL the public API changed and nothing under docs/ did:');
      for (const reason of reasons.slice(0, 40)) console.error(`         ${reason}`);
      if (reasons.length > 40) console.error(`         … and ${reasons.length - 40} more`);
      console.error(
        `Update the page that documents it (docs/index.mdx lists them), or, for a change no app sees, label the pull request ` +
          `\`${OPT_OUT_LABEL}\` or write a line \`Docs: none (why)\` in its description, then re-run the failed jobs.`,
      );
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
