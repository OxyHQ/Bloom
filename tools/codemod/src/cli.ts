#!/usr/bin/env node
/**
 * bloom-language-codemod <app dir> [--css <entry>] [--write] [--out <dir>] [--package <name>=<dir>] [--fixtures]
 * bloom-language-codemod imports <dir> [--write]   (see imports.ts)
 *
 * Reads every .tsx under <app dir> (tests and stories left out), converts what
 * converts exactly, and writes the report (`report.generated.json`, `report.md`) to
 * <out>. With `--write` the files are rewritten in place; without it the
 * converted files go to <out>/files. `--css` is the app's NativeWind entry
 * (default: global.css or styles/global.css); its theme is checked against
 * Bloom's for every class (see overrides.ts). `--package <name>=<dir>` resolves
 * a CSS package the app imports from a checkout of it (`@oxy.so/app-preset`)
 * when the app's own install does not hold it. `--fixtures` also writes the
 * parity corpus (<out>/corpus.generated.tsx, fixtures.generated.json and the
 * app's stylesheet app.generated.css), which the parity suites render from a
 * Bloom checkout.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

// The language is the app's (BLOOM_LANGUAGE_FROM, set in main before anything reads it), so the
// modules that read its spec load after that: they are imported in main, not here.
import type { FileResult } from './transform';

const IGNORED =
  /(\.stories\.|__tests__|__mocks__|\.test\.|\.spec\.|\/test\/|node_modules|\/examples\/|\.d\.ts$)/;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (IGNORED.test(path) || name.startsWith('.')) continue;
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (path.endsWith('.tsx')) out.push(path);
  }
  return out.sort();
}

function arg(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

const USAGE = `Usage: bloom-language-codemod <app dir> [options]
       bloom-language-codemod imports <dir> [--write]
       bloom-language-codemod vocabulary <dir> [--write]

Moves the app's NativeWind className JSX and Bloom JSX to the Bloom language
where the result renders the same, and reports why the rest stays JSX.

Options:
  --out <dir>              where the report and converted files go
                           (default: <app dir>/.bloom-language-codemod)
  --write                  rewrite the app's files in place
  --css <entry>            the app's NativeWind CSS entry
                           (default: global.css or styles/global.css)
  --package <name>=<dir>   read a CSS package the app imports from <dir>
  --fixtures               also write the parity corpus (proven from a Bloom checkout)
  --files <list>           convert only the files named in <list> (one path per line, relative to
                           the app dir); every file is still read, for what the others import
  --manifest <file>        write what each file became (method, elements converted, why not)
  --allow-vocabulary-mismatch
                           run although the app's installed language is not the one this codemod
                           is pinned to (what it writes may not compile there)
  -h, --help               show this help

imports: moves each TS import of the language to the entry that exports it now
(2.0.0 gave each family of nodes its own: Row from '@oxy.so/bloom-language/containers',
TextField from '/inputs'), read from the language's package.json#exports. A second run
changes nothing. Without --write it lists what it would move.

vocabulary: moves the app's own .bloom modules (and TS that imports the language) to the names the
language has now: .header(…) is .topToolbar(…), Header(…) is TopToolbar(…), PageFooter(…) is
BottomToolbar(…), and so on (see vocabulary.ts). Without --write it lists what it would move.
`;

/** `imports <dir> [--write]`: each of the language's TS imports from the entry that exports it. */
async function imports(): Promise<void> {
  const dir = resolve(process.argv[3] ?? '.');
  const write = process.argv.includes('--write');
  const { exportMap, rewriteImports } = await import('./imports.js');
  const map = exportMap();
  const tsFiles = (d: string): string[] =>
    readdirSync(d).flatMap((name) => {
      const path = join(d, name);
      if (name === 'node_modules' || name.startsWith('.')) return [];
      if (statSync(path).isDirectory()) return tsFiles(path);
      return /\.(ts|tsx|mts|cts)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
    });
  let changed = 0;
  let names = 0;
  for (const path of tsFiles(dir).sort()) {
    const result = rewriteImports(readFileSync(path, 'utf8'), map);
    if (!result.changed) continue;
    changed += 1;
    names += result.moved.length;
    const moves = result.moved.map((m) => `${m.name} → ${m.to}`).join(', ');
    console.log(`${relative(dir, path)}: ${moves}`);
    if (write) writeFileSync(path, result.code);
  }
  console.log(
    `${write ? 'moved' : 'would move'} ${names} import(s) in ${changed} file(s)${write ? '' : ' (pass --write to rewrite them)'}`,
  );
}

/** `vocabulary <dir> [--write]`: the app's own sources, on the language's current names. */
async function vocabulary(): Promise<void> {
  const dir = resolve(process.argv[3] ?? '.');
  const write = process.argv.includes('--write');
  process.env.BLOOM_LANGUAGE_FROM = dir;
  const { installedSpec, migrateVocabulary, vocabularyAgainst } = await import('./vocabulary.js');
  const problems = vocabularyAgainst(installedSpec());
  if (problems.length) {
    console.error(
      `bloom-language-codemod: the language installed in ${dir} does not speak the vocabulary this codemod is pinned to:\n  ${problems.join('\n  ')}`,
    );
    process.exitCode = 1;
    return;
  }
  const changed = migrateVocabulary(dir, write);
  for (const [file, calls] of changed) console.log(`${file}: ${calls} name(s)`);
  console.log(
    `${write ? 'moved' : 'would move'} ${changed.reduce((n, [, c]) => n + c, 0)} name(s) in ${changed.length} file(s)${write ? '' : ' (pass --write to rewrite them)'}`,
  );
}

/**
 * The codemod writes the vocabulary of the language it was built against (`bloomPin` in package.json:
 * the digest of its spec), and the app compiles it with the language and compiler it installs. An app on
 * another language fails at its build, far from here, so it fails here.
 */
function checkPin(app: string): string | undefined {
  const pin = (
    JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as {
      bloomPin: { language: string; spec: string; legacy: { language: string; spec: string }[] };
    }
  ).bloomPin;
  const installed = join(
    dirname(createRequire(join(app, 'noop.js')).resolve('@oxy.so/bloom-language/package.json')),
    'spec/language.json',
  );
  const digest = createHash('sha256').update(readFileSync(installed)).digest('hex');
  if (digest === pin.spec || pin.legacy.some((l) => l.spec === digest)) return undefined;
  const version = (
    JSON.parse(readFileSync(join(dirname(installed), '..', 'package.json'), 'utf8')) as {
      version: string;
    }
  ).version;
  return `the language the app installs (@oxy.so/bloom-language ${version}) speaks another vocabulary than the one this codemod is pinned to (${pin.language} of this checkout, spec ${pin.spec.slice(0, 12)}; or the released ${pin.legacy.map((l) => l.language).join(' and ')} before the toolbar rename): what it writes would not compile there. Install the language and the compiler from the Bloom commit of this codemod (they are released together), run \`vocabulary\` over the app's own sources, then convert.`;
}

async function main(): Promise<void> {
  if (process.argv[2] === 'imports') {
    await imports();
    return;
  }
  if (process.argv[2] === 'vocabulary') {
    await vocabulary();
    return;
  }
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    process.stdout.write(USAGE);
    return;
  }
  const app = resolve(process.argv[2] ?? '.');
  if (!existsSync(app) || !statSync(app).isDirectory()) {
    process.stderr.write(`bloom-language-codemod: ${app} is not a directory\n\n${USAGE}`);
    process.exitCode = 1;
    return;
  }
  if (!process.argv.includes('--allow-vocabulary-mismatch')) {
    const mismatch = checkPin(app);
    if (mismatch) {
      process.stderr.write(`bloom-language-codemod: ${mismatch}\n`);
      process.exitCode = 1;
      return;
    }
  }
  process.env.BLOOM_LANGUAGE_FROM = app;
  const [
    { BEFORE_BLOOM, corpusModule },
    { overriddenClasses },
    { report },
    { loadTable },
    tailwindModule,
    { transformSource },
  ] = await Promise.all([
    import('./corpus.js'),
    import('./overrides.js'),
    import('./report.js'),
    import('./table.js'),
    import('./tailwind.js'),
    import('./transform.js'),
  ]);
  const { packageCandidates, packageRoot, tailwind } = tailwindModule;
  const { installedSpec, isLegacyVocabulary, toLegacyVocabulary } = await import('./vocabulary.js');
  // An app on a released language before the toolbar rename builds with its names, not the language's now.
  const legacy = isLegacyVocabulary(installedSpec());
  const out = resolve(arg('--out') ?? join(app, '.bloom-language-codemod'));
  const filesFilter = arg('--files')
    ? new Set(
        readFileSync(resolve(arg('--files') as string), 'utf8')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
      )
    : undefined;
  const write = process.argv.includes('--write');
  const withFixtures = process.argv.includes('--fixtures');
  const cssEntry =
    arg('--css') ?? ['global.css', 'styles/global.css'].map((f) => join(app, f)).find(existsSync);
  const table = loadTable();
  const roots: Record<string, string> = {};
  process.argv.forEach((value, i) => {
    if (process.argv[i - 1] !== '--package') return;
    const [name, dir] = value.split('=');
    if (name && dir) roots[name] = resolve(dir);
  });
  const sources = files(app).map((path) => ({ path, source: readFileSync(path, 'utf8') }));

  // The classes the app writes, checked against Bloom's stylesheet first.
  const classes = new Set<string>();
  /** A module a file imports by a relative or `@/` specifier, read from the app. */
  const readModule = (from: string) => (specifier: string) => {
    const base = specifier.startsWith('@/')
      ? join(app, specifier.slice(2))
      : resolve(dirname(from), specifier);
    for (const candidate of ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext))
      if (existsSync(candidate) && statSync(candidate).isFile())
        return readFileSync(candidate, 'utf8');
    return undefined;
  };
  for (const { path, source } of sources) {
    // A file the codemod cannot read is reported by the pass below; it does not stop the others.
    try {
      for (const c of transformSource(source, { table, readModule: readModule(path) }).classes)
        classes.add(c);
    } catch {}
  }
  const overridden = cssEntry
    ? await overriddenClasses(readFileSync(cssEntry, 'utf8'), cssEntry, [...classes], roots)
    : new Set<string>();

  const results: { file: string; result: FileResult }[] = [];
  for (const { path, source } of sources) {
    const file = relative(app, path);
    let result: FileResult;
    try {
      result = transformSource(source, {
        table,
        overridden,
        fixtures: withFixtures,
        name: file,
        readModule: readModule(path),
      });
    } catch (error) {
      console.error(`${file}: ${(error as Error).message}`);
      continue;
    }
    if (legacy && result.changed) result = { ...result, code: toLegacyVocabulary(result.code) };
    results.push({ file, result });
    if (!result.changed) continue;
    if (filesFilter && !filesFilter.has(file)) continue;
    const target = write ? path : join(out, 'files', file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, result.code);
  }
  mkdirSync(out, { recursive: true });
  if (arg('--manifest')) {
    const manifest = results
      .filter(({ file }) => !filesFilter || filesFilter.has(file))
      .map(({ file, result }) => ({
        file,
        method: result.changed ? 'codemod' : 'unchanged',
        candidates: result.candidates,
        converted: result.converted,
        unconverted: [
          ...new Set(result.unconverted.flatMap((u) => u.reasons.map((r) => r.code))),
        ].sort(),
      }));
    writeFileSync(
      resolve(arg('--manifest') as string),
      `${JSON.stringify({ files: manifest }, null, 1)}\n`,
    );
  }
  const { json, markdown } = report(results, { app, overridden });
  writeFileSync(join(out, 'report.generated.json'), `${JSON.stringify(json, null, 2)}\n`);
  writeFileSync(join(out, 'report.md'), markdown);
  if (withFixtures) {
    const fixtures = results.flatMap(({ result }) => result.fixtures);
    writeFileSync(join(out, 'fixtures.generated.json'), `${JSON.stringify(fixtures, null, 1)}\n`);
    writeFileSync(join(out, 'corpus.generated.tsx'), corpusModule(fixtures, out));
    // The app's classes in the corpus, and the before side's Bloom's own, which
    // the app compiles too (its `@source` over Bloom's lib). That Bloom is a
    // devDependency: the corpus is proven from a Bloom checkout.
    const before = packageRoot(BEFORE_BLOOM, [__dirname]);
    if (before === undefined)
      throw new Error(
        `--fixtures needs ${BEFORE_BLOOM} (Bloom 22, the before side's Bloom), which a Bloom checkout installs: run it there`,
      );
    const used = new Set([
      ...fixtures.flatMap((f) => f.classes),
      ...packageCandidates(join(before, 'lib/module')),
    ]);
    const css = cssEntry
      ? (await tailwind(readFileSync(cssEntry, 'utf8'), cssEntry, roots)).build([...used])
      : '';
    writeFileSync(join(out, 'app.generated.css'), css);
  }
  console.log(markdown.split('\n').slice(0, 14).join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
